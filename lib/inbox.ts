import type { PostgrestClient } from "@supabase/postgrest-js";
import { after } from "next/server";
import { achievementsFor } from "@/lib/achievements";
import { groupAchievements } from "@/lib/groupAchievements";
import { loadGroupData } from "@/lib/postcards";
import { notifyGroupAchievements } from "@/lib/push";
import { computeStats } from "@/lib/stats";
import type { Member, Postcard } from "@/lib/types";

export type InboxMessage = {
  id: string;
  kind: "arrived" | "achievement" | "meetup" | "comment" | "rating" | "tiebreak";
  title: string;
  body: string;
  link: string | null;
  created_at: string;
  read_at: string | null;
};

/**
 * Tell the database which achievements this member has right now, and which the
 * group has; it adds an inbox message for any that are new (migrations 0020 and
 * 0034: a group one goes to everyone, whoever's visit noticed it). Never throws: the inbox
 * mustn't break a page, e.g. before the migration has run.
 */
export async function recordAchievements(supabase: PostgrestClient, member: Member): Promise<void> {
  try {
    const { postcards, members, membersById } = await loadGroupData(supabase, member);
    const stats = computeStats(members, postcards).get(member.id);
    if (!stats) return;
    const earned = achievementsFor(member, stats, postcards, membersById).filter((a) => a.earned);
    await Promise.all([
      supabase.rpc("record_achievements", { p_ids: earned.map((a) => a.id), p_names: earned.map((a) => a.name) }),
      recordGroupAchievements(supabase, member, postcards, members),
    ]);
  } catch {
    // Inbox is a nice-to-have
  }
}

async function recordGroupAchievements(supabase: PostgrestClient, member: Member, postcards: Postcard[], members: Member[]) {
  // No cards could also mean they failed to load. Recording that as the group's first
  // look would announce everything it already has the next time.
  if (postcards.length === 0) return;
  const earned = groupAchievements(postcards, members).filter((a) => a.earned);
  const { data } = await supabase.rpc("record_group_achievements", {
    p_ids: earned.map((a) => a.id),
    p_names: earned.map((a) => a.name),
  });
  const fresh = earned.filter((a) => ((data ?? []) as string[]).includes(a.id));
  if (fresh.length === 0) return;
  const current = members.filter((m) => m.user_id && !m.left_at).map((m) => m.id);
  // After the response, so the page never waits on phones
  after(() => notifyGroupAchievements(supabase, current, fresh));
}

/** Unread inbox messages, not counting binned ones (0 if the inbox isn't there yet). */
export async function unreadCount(supabase: PostgrestClient, memberId: string): Promise<number> {
  const { count } = await supabase
    .from("inbox_messages")
    .select("id", { count: "exact", head: true })
    .eq("member_id", memberId)
    .is("read_at", null)
    .is("deleted_at", null);
  return count ?? 0;
}

const RECENT_DAYS = 7;

/**
 * Your achievements unlocked in the last week, by id → when. The ones you
 * already had when the inbox first checked (the "_checked" moment) don't count.
 */
export async function recentAchievements(supabase: PostgrestClient, memberId: string): Promise<Map<string, string>> {
  const { data } = await supabase.from("member_achievements").select("achievement_id, earned_at").eq("member_id", memberId);
  const rows = (data ?? []) as { achievement_id: string; earned_at: string }[];
  const checked = Date.parse(rows.find((r) => r.achievement_id === "_checked")?.earned_at ?? "");
  const since = Date.now() - RECENT_DAYS * 86_400_000;
  return new Map(
    rows
      .filter((r) => {
        const at = Date.parse(r.earned_at);
        return r.achievement_id !== "_checked" && at > checked && at > since;
      })
      .map((r) => [r.achievement_id, new Date(r.earned_at).toISOString()]), // one format, so they sort right
  );
}
