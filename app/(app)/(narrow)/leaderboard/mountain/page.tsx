import Link from "next/link";
import { Avatar } from "@/components/Avatar";
import { Flag } from "@/components/Flag";
import { loadGroupData } from "@/lib/postcards";
import {
  MAX_SCORE,
  STAMP_BONUS,
  TOP_SCORE,
  buildMountain,
  canRate,
  duelWinner,
  formatScore,
  loadBoard,
  loadDuels,
  loadMyDuelVotes,
  loadMyRatings,
  loadTwins,
  pairKey,
  type MountainEntry,
} from "@/lib/ratings";
import { requireMember } from "@/lib/session";
import { signPaths } from "@/lib/storage";
import type { MemberWithAvatar, Postcard } from "@/lib/types";
import { DuelVote } from "./DuelVote";

const SUMMIT_ROWS = [1, 2, 3]; // cards per row from the top: the best six make the mountain

export default async function MountainPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const { year: yearParam } = await searchParams;
  const { supabase, member: me } = await requireMember();
  const { postcards, membersById } = await loadGroupData(supabase, me);
  // A card's score only comes back from the database once everyone who can rate
  // it has, so nobody can tell who gave what
  const [board, mine, twins, duels, myVotes] = await Promise.all([
    loadBoard(supabase),
    loadMyRatings(supabase),
    loadTwins(supabase),
    loadDuels(supabase),
    loadMyDuelVotes(supabase),
  ]);

  // Cards with the same score go to a tie-break vote; the winner goes above
  const { entries: all, ties: allTies } = buildMountain(postcards, board, twins, duels);
  const years = [...new Set(all.map((e) => e.card.sent_on.slice(0, 4)))].sort().reverse();
  const year = yearParam && years.includes(yearParam) ? yearParam : null;
  const entries = year ? all.filter((e) => e.card.sent_on.startsWith(year)) : all;
  const onMountain = new Set(entries.map((e) => e.card.id));
  // Votes still going (a finished one has a winner, unless it came out level)
  const ties = allTies.filter((t) => onMountain.has(t.a.card.id) && onMountain.has(t.b.card.id) && !duelWinner(t.duel));
  const everyone = [...membersById.values()].filter((m) => !m.left_at).length;

  const ratedByMe = new Set(mine.map((r) => r.postcard_id));
  const inYear = (c: Postcard) => !year || c.sent_on.startsWith(year);
  const toRate = postcards.filter((c) => canRate(c, me.id, twins) && !ratedByMe.has(c.id) && inYear(c));
  // Rated by you (or yours), still waiting on the others
  const waiting = postcards.filter((c) => {
    const row = board.get(c.id);
    return row && !onMountain.has(c.id) && inYear(c) && (ratedByMe.has(c.id) || c.sender_id === me.id);
  });

  const urls = await signPaths(
    supabase,
    "postcards",
    [...entries.map((e) => e.card), ...toRate, ...waiting].map((c) => c.front_path),
  );
  const front = (c: Postcard) => (c.front_path ? (urls.get(c.front_path) ?? null) : null);

  // Carve the top of the list into rows of 1, 2 and 3 for the mountain
  const rows: MountainEntry[][] = [];
  let taken = 0;
  for (const size of SUMMIT_ROWS) {
    const row = entries.slice(taken, taken + size);
    if (row.length) rows.push(row);
    taken += size;
  }
  const rest = entries.slice(taken);

  return (
    <div className="space-y-8">
      <div>
        <Link href="/leaderboard" className="text-sm text-ink-soft hover:text-ink">
          ← Leaderboard
        </Link>
        <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight">The card mountain</h1>
        <p className="mt-1 text-ink-soft">
          Everyone rates each other&apos;s cards from 1 to {MAX_SCORE} on looks and originality, with the stamp as a bonus on
          top. The best card sits on the summit.
        </p>
      </div>

      {years.length > 0 && (
        <nav className="flex flex-wrap gap-2" aria-label="Which year">
          <YearChip href="/leaderboard/mountain" label="All time" active={!year} />
          {years.map((y) => (
            <YearChip key={y} href={`/leaderboard/mountain?year=${y}`} label={y} active={year === y} />
          ))}
        </nav>
      )}

      {ties.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="font-display text-xl font-semibold">Tie-break ({ties.length})</h2>
            <p className="text-sm text-ink-soft">
              Same score, so everyone picks the better one. Nobody sees the votes; the winner just goes above.
            </p>
          </div>
          {ties.map(({ a, b, duel }) => {
            const side = (e: MountainEntry) => ({
              id: e.card.id,
              city: e.card.from_city ?? "Somewhere",
              sender: membersById.get(e.card.sender_id ?? "")?.display_name ?? "someone",
              url: front(e.card),
            });
            const key = pairKey(a.card.id, b.card.id);
            return (
              <DuelVote
                key={key}
                a={side(a)}
                b={side(b)}
                score={formatScore(a.score.score)}
                mine={myVotes.get(key) ?? null}
                voted={duel?.voted ?? 0}
                needed={duel?.needed ?? everyone}
              />
            );
          })}
        </section>
      )}

      {rows.length ? (
        <section className="relative overflow-hidden rounded-2xl border border-ink/10 bg-[#eef1ec] px-3 pb-5 pt-6 sm:px-6">
          <Peaks />
          <ol className="relative space-y-3">
            {rows.map((row, r) => (
              <li key={r} className="flex justify-center gap-2 sm:gap-3">
                {row.map((e, i) => {
                  const rank = SUMMIT_ROWS.slice(0, r).reduce((a, b) => a + b, 0) + i + 1;
                  return (
                    <SummitCard
                      key={e.card.id}
                      entry={e}
                      rank={rank}
                      url={front(e.card)}
                      sender={membersById.get(e.card.sender_id ?? "")}
                      wide={r === 0}
                    />
                  );
                })}
              </li>
            ))}
          </ol>
        </section>
      ) : (
        <p className="card text-sm text-ink-soft">
          {toRate.length
            ? "Nothing on the mountain yet. A card lands here once everyone has rated it, so start with the ones below."
            : "Nothing on the mountain yet. A card lands here once everyone has rated it."}
        </p>
      )}

      {rest.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-xl font-semibold">Further down</h2>
          <ol className="overflow-hidden rounded-2xl border border-ink/10 bg-white/75">
            {rest.map((e, i) => {
              const sender = membersById.get(e.card.sender_id ?? "");
              const url = front(e.card);
              return (
                <li key={e.card.id} className="border-b border-ink/10 last:border-b-0">
                  <Link href={`/postcards/${e.card.id}#rating`} className="flex items-center gap-3 px-4 py-3 transition hover:bg-white">
                    <span className="w-6 shrink-0 text-center font-display text-sm font-semibold tabular-nums text-ink-soft">
                      {taken + i + 1}
                    </span>
                    <Thumb url={url} card={e.card} className="h-10 w-14" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{e.card.from_city}</span>
                      <span className="block truncate text-xs text-ink-soft">
                        from {sender?.display_name ?? "someone"}
                        {e.copies.length > 0 && ` · sent ${e.copies.length + 1} times`} · {e.score.count}{" "}
                        {e.score.count === 1 ? "rating" : "ratings"}
                      </span>
                    </span>
                    <span className="shrink-0 font-display text-xl font-semibold tabular-nums">{formatScore(e.score.score)}</span>
                  </Link>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {toRate.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="font-display text-xl font-semibold">Still to rate ({toRate.length})</h2>
            <p className="text-sm text-ink-soft">
              A card only goes on the mountain once everyone has rated it, so these are waiting on you.
            </p>
          </div>
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {toRate.map((c) => (
              <li key={c.id}>
                <Link href={`/postcards/${c.id}#rating`} className="block rounded-lg transition hover:opacity-85">
                  <Thumb url={front(c)} card={c} className="aspect-[3/2] w-full" />
                  <span className="mt-1 block truncate text-xs text-ink-soft">{c.from_city}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {waiting.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="font-display text-xl font-semibold">Waiting for the others ({waiting.length})</h2>
            <p className="text-sm text-ink-soft">
              Nobody sees a card&apos;s score until everyone has rated it, so nobody can tell who gave what.
            </p>
          </div>
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {waiting.map((c) => {
              const row = board.get(c.id)!;
              return (
                <li key={c.id}>
                  <Link href={`/postcards/${c.id}#rating`} className="block rounded-lg transition hover:opacity-85">
                    <Thumb url={front(c)} card={c} className="aspect-[3/2] w-full" />
                    <span className="mt-1 flex justify-between gap-1 text-xs text-ink-soft">
                      <span className="truncate">{c.from_city}</span>
                      <span className="shrink-0 tabular-nums">
                        {row.rated}/{row.needed}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <p className="text-xs text-ink-soft">
        A card&apos;s score is everyone&apos;s average for looks and originality, plus a stamp bonus of up to +{STAMP_BONUS} (a
        stamp rated 1 adds nothing, one rated 5 adds the lot), so the top score is {TOP_SCORE}. A hand-delivered card has no
        stamp, so no bonus. Two cards on the same score go to a tie-break vote. You can&apos;t rate your own cards.
      </p>
    </div>
  );
}

function YearChip({ href, label, active }: { href: string; label: string; active: boolean }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${
        active ? "border-ink bg-ink text-paper" : "border-ink/20 bg-white/70 text-ink-soft hover:text-ink"
      }`}
    >
      {label}
    </Link>
  );
}

function SummitCard({
  entry: { card, score },
  rank,
  url,
  sender,
  wide,
}: {
  entry: MountainEntry;
  rank: number;
  url: string | null;
  sender: MemberWithAvatar | undefined;
  wide: boolean;
}) {
  return (
    <Link
      href={`/postcards/${card.id}#rating`}
      className={`relative block min-w-0 rounded-md bg-[#fffdf8] p-1.5 shadow-[0_6px_16px_-8px_rgb(42_38_34/0.5)] transition hover:-translate-y-0.5 ${
        wide ? "w-[62%] sm:w-[46%]" : "w-[31%] sm:w-[28%]"
      }`}
    >
      {rank === 1 && (
        <span className="absolute -top-4 left-1/2 z-10 -translate-x-1/2 text-2xl drop-shadow" aria-label="On the summit">
          🚩
        </span>
      )}
      <Thumb url={url} card={card} className="aspect-[3/2] w-full" />
      <span className="absolute left-0.5 top-0.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-ink px-1.5 text-xs font-semibold tabular-nums text-paper">
        {rank}
      </span>
      <span className="mt-1.5 flex items-center gap-1.5 px-0.5">
        <span className="min-w-0 flex-1">
          <span className={`block truncate font-medium ${wide ? "text-sm" : "text-xs"}`}>{card.from_city}</span>
          {sender && (
            <span className="flex items-center gap-1 text-[11px] text-ink-soft">
              <Avatar name={sender.display_name} color={sender.color} url={sender.avatar_url} size={14} />
              <span className="truncate">{sender.display_name}</span>
            </span>
          )}
        </span>
        <span className={`shrink-0 font-display font-semibold tabular-nums ${wide ? "text-xl" : "text-base"}`}>
          {formatScore(score.score)}
        </span>
      </span>
    </Link>
  );
}

function Thumb({ url, card, className }: { url: string | null; card: Postcard; className: string }) {
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt={`Postcard from ${card.from_city}`} className={`${className} rounded object-cover`} loading="lazy" />
  ) : (
    <span className={`${className} flex items-center justify-center rounded bg-paper-deep`}>
      {card.from_country_code && <Flag code={card.from_country_code} size={20} />}
    </span>
  );
}

/** The mountain behind the cards: two ranges and a snowy summit. */
function Peaks() {
  return (
    <svg viewBox="0 0 400 240" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
      <path d="M0 240 L70 120 L120 165 L200 20 L280 150 L330 105 L400 240 Z" fill="#c9d3c4" />
      <path d="M0 240 L110 150 L170 190 L230 140 L400 240 Z" fill="#b5c2ae" />
      <path d="M200 20 L223 62 L210 56 L200 66 L189 55 L178 60 Z" fill="#fffdf8" />
    </svg>
  );
}
