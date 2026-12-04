"use server";

import { revalidatePath } from "next/cache";
import { requireMember } from "@/lib/session";

/** Your tie-break vote: which of two cards with the same score is better. You can change it. */
export async function voteDuel(x: string, y: string, winner: string): Promise<{ error?: string }> {
  const { supabase, member } = await requireMember();
  if (x === y || (winner !== x && winner !== y)) return { error: "Pick one of the two cards." };
  const [card_a, card_b] = x < y ? [x, y] : [y, x];
  const { error } = await supabase
    .from("postcard_duel_votes")
    .upsert({ card_a, card_b, member_id: member.id, winner }, { onConflict: "card_a,card_b,member_id" });
  if (error) return { error: error.code === "42501" ? "That vote is closed: everyone has voted." : error.message };
  revalidatePath("/leaderboard/mountain");
  return {};
}
