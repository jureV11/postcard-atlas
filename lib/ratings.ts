import type { PostgrestClient } from "@supabase/postgrest-js";
import type { Postcard } from "@/lib/types";

// Rating postcards for the card mountain (migration 0029). The database decides
// who may rate (not your own card, only once it's arrived and public) and keeps
// everyone's ratings private: you only ever read your own, and a card's averages
// only come out once everyone who can rate it has.

export const CRITERIA = [
  { key: "looks", label: "Looks", question: "Do you like how it looks?" },
  { key: "originality", label: "Originality", question: "Have you seen a card like this before?" },
  { key: "stamp", label: "Stamp", question: "How cool is the stamp?" },
] as const;
export type Criterion = (typeof CRITERIA)[number]["key"];
export const MAX_SCORE = 5;

export type RatingRow = { postcard_id: string; looks: number; originality: number; stamp: number | null };
export type Scores = { looks: number; originality: number; stamp: number | null };

/** Can this person rate this card? A copy (twin) is rated through its original. (The database checks the same.) */
export const canRate = (card: Postcard, viewerId: string, twins: Map<string, string>) =>
  card.status === "received" && card.is_public && card.sender_id !== viewerId && !twins.has(card.id);

/** Copies of another card from the same sender: copy id → original id. Empty if migration 0029 hasn't run yet. */
export async function loadTwins(supabase: PostgrestClient) {
  const { data } = await supabase.rpc("postcard_twin_links");
  return new Map(((data ?? []) as { postcard_id: string; same_as: string }[]).map((r) => [r.postcard_id, r.same_as]));
}

/** A card's progress: how many have rated it, out of how many can, and its averages once that's everyone. */
export type BoardRow = {
  postcard_id: string;
  rated: number;
  needed: number;
  looks: number | null;
  originality: number | null;
  stamp: number | null;
};

export type CardScore = {
  score: number; // average of the three criteria, 0–5
  byCriterion: Record<Criterion, number>;
  count: number; // how many people rated it
};

/**
 * A card's score, or null while not everyone has rated it. A hand-delivered card
 * has no stamp, so its stamp counts as 0: posting a card is worth more.
 */
export function scoreOf(row: BoardRow | undefined, card: Pick<Postcard, "hand_delivered">): CardScore | null {
  if (!row || row.looks === null || row.originality === null) return null;
  const stamp = card.hand_delivered ? 0 : row.stamp;
  if (stamp === null) return null;
  const byCriterion = { looks: Number(row.looks), originality: Number(row.originality), stamp: Number(stamp) };
  return { score: (byCriterion.looks + byCriterion.originality + byCriterion.stamp) / 3, byCriterion, count: row.rated };
}

/** One decimal, the way scores are shown: 4.3 */
export const formatScore = (n: number) => (Math.round(n * 10) / 10).toFixed(1);

/** Your own ratings (nobody else's are readable). Empty if migration 0029 hasn't run yet. */
export async function loadMyRatings(supabase: PostgrestClient, cardId?: string) {
  let query = supabase.from("postcard_ratings").select("postcard_id, looks, originality, stamp");
  if (cardId) query = query.eq("postcard_id", cardId);
  const { data } = await query;
  return (data ?? []) as RatingRow[];
}

/** Every rateable card's progress and, once complete, its averages. Empty if migration 0029 hasn't run yet. */
export async function loadBoard(supabase: PostgrestClient) {
  const { data } = await supabase.rpc("postcard_rating_board");
  return new Map(((data ?? []) as BoardRow[]).map((r) => [r.postcard_id, r]));
}

export type MountainEntry = { card: Postcard; score: CardScore; copies: Postcard[] };

/**
 * The mountain: cards everyone has rated, best first. Ties go to the card more
 * people rated, then the older one (it got there first).
 */
export function buildMountain(cards: Postcard[], board: Map<string, BoardRow>, twins: Map<string, string>): MountainEntry[] {
  return cards
    .flatMap((card) => {
      const score = card.status === "received" && card.is_public ? scoreOf(board.get(card.id), card) : null;
      const copies = cards.filter((c) => twins.get(c.id) === card.id);
      return score ? [{ card, score, copies }] : [];
    })
    .sort(
      (a, b) =>
        b.score.score - a.score.score || b.score.count - a.score.count || a.card.sent_on.localeCompare(b.card.sent_on),
    );
}
