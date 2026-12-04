"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CRITERIA,
  MAX_SCORE,
  MIN_SCORE,
  SCORE_STEP,
  STAMP_BONUS,
  TOP_SCORE,
  formatPoints,
  formatScore,
  type CardScore,
  type RatingRow,
  type Scores,
} from "@/lib/ratings";
import { removeRating, saveRating } from "./rating-actions";

/**
 * Rating a postcard for the card mountain: 1 to 5 in half points on each criterion, with a slider (the stamp
 * is a bonus on top of the other two). Nobody sees
 * anyone else's scores: the card's averages only show once everyone who can rate
 * it has (the database keeps them back until then). Its sender can't rate it.
 */
export function PostcardRating({
  cardId,
  handDelivered,
  mine,
  rated,
  needed,
  score,
  isSender,
  original,
}: {
  cardId: string; // the card being rated: for a copy (twin), its original
  handDelivered: boolean; // no stamp, so no stamp bonus
  mine: RatingRow | null;
  rated: number; // how many have rated it
  needed: number; // how many can (everyone in the group but its sender)
  score: CardScore | null; // only once rated === needed
  isSender: boolean;
  original: { id: string; label: string } | null; // set when this page's card is a copy of another
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(!mine && !isSender);
  // Numbers from the database can arrive as strings ("4.5")
  const fromRow = (r: RatingRow | null): Partial<Scores> =>
    r ? { looks: Number(r.looks), originality: Number(r.originality), stamp: r.stamp === null ? null : Number(r.stamp) } : {};
  const [draft, setDraft] = useState<Partial<Scores>>(fromRow(mine));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toPick = CRITERIA.filter((c) => c.key !== "stamp" || !handDelivered);
  const complete = toPick.every((c) => typeof draft[c.key] === "number");

  async function run(fn: () => Promise<{ error?: string }>, done: () => void) {
    setBusy(true);
    setError(null);
    const { error } = await fn();
    setBusy(false);
    if (error) return setError(error);
    done();
    router.refresh();
  }

  const save = () =>
    run(
      () =>
        saveRating(cardId, {
          looks: draft.looks!,
          originality: draft.originality!,
          stamp: handDelivered ? null : draft.stamp!,
        }),
      () => setEditing(false),
    );
  const takeBack = () =>
    run(
      () => removeRating(cardId),
      () => {
        setDraft({});
        setEditing(true);
      },
    );

  const yours = (key: (typeof CRITERIA)[number]["key"]) => (mine?.[key] != null ? formatPoints(Number(mine[key])) : "—");

  return (
    <section className="card space-y-4" id="rating">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-xl font-semibold">{isSender ? "How your card was rated" : "Rate this card"}</h2>
        <Link href="/leaderboard/mountain" className="text-sm text-ink-soft hover:text-ink">
          ⛰ The card mountain →
        </Link>
      </div>

      {original && (
        <p className="rounded-lg bg-paper-deep px-3.5 py-2.5 text-sm">
          The same card as{" "}
          <Link href={`/postcards/${original.id}#rating`} className="font-medium underline underline-offset-2">
            {original.label}
          </Link>
          , so they count as one: rating it here rates both, and it goes on the mountain once.
        </p>
      )}

      {editing ? (
        <div className="space-y-4">
          <p className="text-sm text-ink-soft">
            Just the card itself, {MIN_SCORE} to {MAX_SCORE} (half points too), higher is better. The stamp is a bonus on top,
            worth up to +{STAMP_BONUS}. Nobody sees what you gave: the card&apos;s score only shows once everyone has rated it.
          </p>
          {CRITERIA.map((c) => (
            <fieldset key={c.key}>
              <legend className="text-sm">
                <span className="font-medium">{c.label}</span>
                {c.key === "stamp" && <span className="text-ink-soft"> · bonus</span>}
              </legend>
              {c.key === "stamp" && handDelivered ? (
                <p className="mt-2 text-sm text-ink-soft">Handed over in person, so no stamp and no bonus.</p>
              ) : (
                <div className="mt-2 flex items-center gap-3">
                  <input
                    type="range"
                    min={MIN_SCORE}
                    max={MAX_SCORE}
                    step={SCORE_STEP}
                    value={draft[c.key] ?? (MIN_SCORE + MAX_SCORE) / 2}
                    onChange={(e) => setDraft((d) => ({ ...d, [c.key]: Number(e.target.value) }))}
                    aria-label={`${c.label}, ${MIN_SCORE} to ${MAX_SCORE}`}
                    className={`h-11 min-w-0 flex-1 accent-[#c2503a] ${typeof draft[c.key] === "number" ? "" : "opacity-40"}`}
                  />
                  <span className="w-12 shrink-0 text-right font-display text-2xl font-semibold tabular-nums">
                    {typeof draft[c.key] === "number" ? formatPoints(draft[c.key]!) : "–"}
                  </span>
                </div>
              )}
            </fieldset>
          ))}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn" disabled={!complete || busy} onClick={save}>
              {mine ? "Save changes" : "Rate it"}
            </button>
            {mine && (
              <button
                type="button"
                className="btn-ghost"
                disabled={busy}
                onClick={() => {
                  setDraft(mine);
                  setEditing(false);
                }}
              >
                Cancel
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {score ? (
            <div className="flex items-center gap-4">
              <span className="date-stamp shrink-0 !text-2xl tabular-nums">{formatScore(score.score)}</span>
              <dl className="grid flex-1 grid-cols-3 gap-2 text-sm">
                {CRITERIA.map((c) => {
                  const avg = score.byCriterion[c.key];
                  return (
                    <div key={c.key}>
                      <dt className="text-ink-soft">{c.label}</dt>
                      <dd className="font-medium tabular-nums">
                        {avg === null ? "no stamp" : formatScore(avg)}
                        {c.key === "stamp" && avg !== null && (
                          <span className="ml-1 text-xs font-normal text-ink-soft">+{formatPoints(Math.round(score.bonus * 100) / 100)}</span>
                        )}
                        {mine && avg !== null && <span className="ml-1 text-xs font-normal text-ink-soft">(you {yours(c.key)})</span>}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </div>
          ) : (
            mine && (
              <p className="text-sm">
                You gave it {toPick.map((c) => `${c.label.toLowerCase()} ${yours(c.key)}`).join(", ")}.
              </p>
            )
          )}
          <p className="text-sm text-ink-soft">
            {score
              ? `Everyone's average for looks and originality, plus the stamp bonus (${score.count} ratings), out of ${TOP_SCORE}. Now that it's out, ratings are locked.`
              : rated === 0
                ? "Nobody has rated it yet."
                : `Rated by ${rated} of ${needed}. The score shows once everyone has, so nobody can tell who gave what. You can change yours until then.`}
          </p>
          {mine && !score && (
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-ghost min-h-9 px-4" disabled={busy} onClick={() => setEditing(true)}>
                Change my rating
              </button>
              <button type="button" className="btn-ghost min-h-9 px-4" disabled={busy} onClick={takeBack}>
                Take it back
              </button>
            </div>
          )}
        </div>
      )}

      {error && <p className="error">{error}</p>}
    </section>
  );
}
