import type { PostgrestClient } from "@supabase/postgrest-js";
import type { Postcard } from "@/lib/types";

// Rating postcards for the card mountain (migration 0029). The database decides
// who may rate (not your own card, only once it's arrived and public) and keeps
// everyone's ratings private: you only ever read your own, and a card's averages
// only come out once everyone who can rate it has.

// No questions next to them on purpose: a hint nudges people to think of one
// thing. Higher is always better.
export const CRITERIA = [
  { key: "looks", label: "Looks" },
  { key: "originality", label: "Originality" },
  { key: "stamp", label: "Stamp" },
] as const;
export type Criterion = (typeof CRITERIA)[number]["key"];
export const MIN_SCORE = 1;
export const MAX_SCORE = 5;
export const SCORE_STEP = 0.5; // half points (migration 0030)
/** The stamp is a bonus on top: a stamp rated 1 adds nothing, one rated 5 adds this much. */
export const STAMP_BONUS = 0.5;
/** The best score a card can get: a perfect posted card. */
export const TOP_SCORE = MAX_SCORE + STAMP_BONUS;

/** The bonus for a stamp's average rating: 1 → +0, 5 → +0.5, straight line in between. */
export const stampBonus = (stamp: number) => ((stamp - MIN_SCORE) / (MAX_SCORE - MIN_SCORE)) * STAMP_BONUS;

export type RatingRow = { postcard_id: string; looks: number; originality: number; stamp: number | null };
export type Scores = { looks: number; originality: number; stamp: number | null };

/** Can this person rate this card? A copy (twin) is rated through its original. (The database checks the same.) */
export const canRate = (card: Postcard, viewerId: string, twins: Map<string, string>) =>
  rateable(card) && card.sender_id !== viewerId && !twins.has(card.id);

/** Arrived and public (lost cards aren't rated, for now). */
export const rateable = (card: Postcard) => card.status === "received" && card.is_public;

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
  score: number; // average of looks and originality, plus the stamp bonus: 1–5.5
  byCriterion: { looks: number; originality: number; stamp: number | null }; // averages; no stamp if hand-delivered
  bonus: number; // the stamp bonus, 0–0.5
  count: number; // how many people rated it
};

/**
 * A card's score, or null while not everyone has rated it: the average of looks
 * and originality, plus the stamp bonus (migration 0031). The stamp can only add,
 * never pull a card down. A hand-delivered card has no stamp, so no bonus.
 */
export function scoreOf(row: BoardRow | undefined, card: Pick<Postcard, "hand_delivered">): CardScore | null {
  if (!row || row.looks === null || row.originality === null) return null;
  if (!card.hand_delivered && row.stamp === null) return null;
  const stamp = card.hand_delivered ? null : Number(row.stamp);
  const byCriterion = { looks: Number(row.looks), originality: Number(row.originality), stamp };
  const bonus = stamp === null ? 0 : stampBonus(stamp);
  return { score: (byCriterion.looks + byCriterion.originality) / 2 + bonus, byCriterion, bonus, count: row.rated };
}

/** One decimal, the way scores are shown: 4.3 (halves round up, as in the database) */
export const formatScore = (n: number) => (Math.round(n * 10 + 1e-9) / 10).toFixed(1);

/** A single rating as given: 4, 4.5 */
export const formatPoints = (n: number) => String(Number(n));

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

// ─── Tie-breaks ─────────────────────────────────────────────────────────────
// Two cards with the same score (as shown, one decimal) go to a vote: everyone in
// the group picks the better one, and the winner goes above. A pair's tally only
// comes back once everyone has voted (migration 0030).

export type DuelRow = { card_a: string; card_b: string; voted: number; needed: number; a_votes: number | null; b_votes: number | null };

/** The database stores a pair with the smaller id first. */
export const pairKey = (x: string, y: string) => (x < y ? `${x}|${y}` : `${y}|${x}`);

/** Every pair's progress and, once everyone has voted, its tally. Empty if migration 0030 hasn't run yet. */
export async function loadDuels(supabase: PostgrestClient) {
  const { data } = await supabase.rpc("postcard_duel_board");
  return new Map(((data ?? []) as DuelRow[]).map((r) => [`${r.card_a}|${r.card_b}`, r]));
}

/** Your own tie-break votes: pair → the card you picked. */
export async function loadMyDuelVotes(supabase: PostgrestClient) {
  const { data } = await supabase.from("postcard_duel_votes").select("card_a, card_b, winner");
  return new Map(((data ?? []) as { card_a: string; card_b: string; winner: string }[]).map((r) => [`${r.card_a}|${r.card_b}`, r.winner]));
}

/** The winner of a finished vote, or null while people are still voting (or it's level). */
export function duelWinner(duel: DuelRow | undefined): string | null {
  if (!duel || duel.a_votes === null || duel.b_votes === null || duel.a_votes === duel.b_votes) return null;
  return duel.a_votes > duel.b_votes ? duel.card_a : duel.card_b;
}

export type Tie = { a: MountainEntry; b: MountainEntry; duel: DuelRow | undefined };

/**
 * The mountain: cards everyone has rated, best first. Cards with the same score
 * are ordered by their tie-break votes (most head-to-head wins first); until a
 * vote is done, the card more people rated, then the older one, goes first.
 */
export function buildMountain(
  cards: Postcard[],
  board: Map<string, BoardRow>,
  twins: Map<string, string>,
  duels: Map<string, DuelRow> = new Map(),
): { entries: MountainEntry[]; ties: Tie[] } {
  const rated = cards.flatMap((card) => {
    const score = rateable(card) ? scoreOf(board.get(card.id), card) : null;
    const copies = cards.filter((c) => twins.get(c.id) === card.id);
    return score ? [{ card, score, copies }] : [];
  });
  const shown = (e: MountainEntry) => formatScore(e.score.score);
  const ties: Tie[] = [];
  const wins = new Map<string, number>();
  for (const [i, a] of rated.entries()) {
    for (const b of rated.slice(i + 1)) {
      if (shown(a) !== shown(b)) continue;
      const duel = duels.get(pairKey(a.card.id, b.card.id));
      ties.push({ a, b, duel });
      const winner = duelWinner(duel);
      if (winner) wins.set(winner, (wins.get(winner) ?? 0) + 1);
    }
  }
  const entries = rated.sort(
    (a, b) =>
      Number(shown(b)) - Number(shown(a)) ||
      (wins.get(b.card.id) ?? 0) - (wins.get(a.card.id) ?? 0) ||
      b.score.count - a.score.count ||
      a.card.sent_on.localeCompare(b.card.sent_on),
  );
  return { entries, ties };
}
