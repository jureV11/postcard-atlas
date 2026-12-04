"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CRITERIA, MAX_SCORE, formatScore, type CardScore, type RatingRow, type Scores } from "@/lib/ratings";
import { removeRating, saveRating } from "./rating-actions";

/**
 * Rating a postcard for the card mountain: 1 to 5 on each criterion. Nobody sees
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
  handDelivered: boolean; // no stamp: it scores 0 there
  mine: RatingRow | null;
  rated: number; // how many have rated it
  needed: number; // how many can (everyone in the group but its sender)
  score: CardScore | null; // only once rated === needed
  isSender: boolean;
  original: { id: string; label: string } | null; // set when this page's card is a copy of another
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(!mine && !isSender);
  const [draft, setDraft] = useState<Partial<Scores>>(mine ?? {});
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

  const yours = (key: (typeof CRITERIA)[number]["key"]) =>
    key === "stamp" && handDelivered ? 0 : (mine?.[key] ?? null);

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
            Just the card itself, 1 to {MAX_SCORE}. Nobody sees what you gave: the card&apos;s score only shows once
            everyone has rated it.
          </p>
          {CRITERIA.map((c) => (
            <fieldset key={c.key}>
              <legend className="text-sm">
                <span className="font-medium">{c.label}</span> <span className="text-ink-soft">· {c.question}</span>
              </legend>
              {c.key === "stamp" && handDelivered ? (
                <p className="mt-2 text-sm text-ink-soft">
                  <span className="font-display text-lg font-semibold text-ink">0</span> · handed over in person, so no
                  stamp. Posted cards can score here.
                </p>
              ) : (
                <div className="mt-2 flex gap-2">
                  {Array.from({ length: MAX_SCORE }, (_, i) => i + 1).map((n) => {
                    const on = draft[c.key] === n;
                    return (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={on}
                        aria-label={`${c.label}: ${n} out of ${MAX_SCORE}`}
                        onClick={() => setDraft((d) => ({ ...d, [c.key]: n }))}
                        className={`h-11 w-11 rounded-full border-[1.5px] font-display text-lg font-semibold tabular-nums transition ${
                          on
                            ? "border-stamp bg-stamp text-paper"
                            : "border-ink/20 bg-[#fffdf8] text-ink-soft hover:border-ink/50 hover:text-ink"
                        }`}
                      >
                        {n}
                      </button>
                    );
                  })}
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
                {CRITERIA.map((c) => (
                  <div key={c.key}>
                    <dt className="text-ink-soft">{c.label}</dt>
                    <dd className="font-medium tabular-nums">
                      {formatScore(score.byCriterion[c.key])}
                      {mine && <span className="ml-1 text-xs font-normal text-ink-soft">(you {yours(c.key)})</span>}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : (
            mine && (
              <p className="text-sm">
                You gave it {CRITERIA.map((c) => `${c.label.toLowerCase()} ${yours(c.key)}`).join(", ")}.
              </p>
            )
          )}
          <p className="text-sm text-ink-soft">
            {score
              ? `Average of everyone's ratings (${score.count}), out of ${MAX_SCORE}.`
              : rated === 0
                ? "Nobody has rated it yet."
                : `Rated by ${rated} of ${needed}. The score shows once everyone has, so nobody can tell who gave what.`}
          </p>
          {mine && (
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
