"use server";

import { revalidatePath } from "next/cache";
import { MAX_SCORE, type Scores } from "@/lib/ratings";
import { requireMember } from "@/lib/session";

type Result = { error?: string };

const NOT_ALLOWED = "You can rate other people's cards once they've arrived and been revealed.";
const ok = (n: unknown) => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= MAX_SCORE;

/** Save your rating (or change it). The stamp is left empty for hand-delivered cards. */
export async function saveRating(cardId: string, scores: Scores): Promise<Result> {
  const { supabase, member } = await requireMember();
  if (!ok(scores.looks) || !ok(scores.originality) || (scores.stamp !== null && !ok(scores.stamp))) {
    return { error: `Pick a score from 1 to ${MAX_SCORE} for each.` };
  }
  const { error } = await supabase.from("postcard_ratings").upsert(
    {
      postcard_id: cardId,
      member_id: member.id,
      looks: scores.looks,
      originality: scores.originality,
      stamp: scores.stamp,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "postcard_id,member_id" },
  );
  if (error) return { error: error.code === "42501" ? NOT_ALLOWED : error.message };
  revalidatePath(`/postcards/${cardId}`);
  revalidatePath("/leaderboard/mountain");
  return {};
}

/** Take your rating back. */
export async function removeRating(cardId: string): Promise<Result> {
  const { supabase, member } = await requireMember();
  const { error } = await supabase.from("postcard_ratings").delete().eq("postcard_id", cardId).eq("member_id", member.id);
  if (error) return { error: error.message };
  revalidatePath(`/postcards/${cardId}`);
  revalidatePath("/leaderboard/mountain");
  return {};
}

/** Mark your card as a copy of another one you sent (or clear it with null). */
export async function setTwin(cardId: string, sameAs: string | null): Promise<Result> {
  const { supabase } = await requireMember();
  const { error } = await supabase.rpc("set_postcard_twin", { p_id: cardId, p_same_as: sameAs });
  if (error) return { error: error.message };
  revalidatePath(`/postcards/${cardId}`);
  if (sameAs) revalidatePath(`/postcards/${sameAs}`);
  revalidatePath("/leaderboard/mountain");
  return {};
}
