"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { voteDuel } from "./actions";

type Side = { id: string; city: string; sender: string; url: string | null };

/**
 * A tie-break: two cards with the same score, "which is better?". Tap one to vote
 * (tap the other to change your mind, until everyone has voted). The result only shows once everyone has.
 */
export function DuelVote({
  a,
  b,
  score,
  mine,
  voted,
  needed,
}: {
  a: Side;
  b: Side;
  score: string; // the score they share, e.g. "4.3"
  mine: string | null; // the card you picked
  voted: number;
  needed: number;
}) {
  const router = useRouter();
  const [picked, setPicked] = useState(mine);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function vote(id: string) {
    if (busy || id === picked) return;
    const before = picked;
    setPicked(id);
    setBusy(true);
    setError(null);
    const { error } = await voteDuel(a.id, b.id, id);
    setBusy(false);
    if (error) {
      setPicked(before);
      return setError(error);
    }
    router.refresh();
  }

  return (
    <div className="card space-y-3 p-4">
      <p className="text-sm">
        <span className="font-medium">Both on {score}.</span>{" "}
        <span className="text-ink-soft">
          {picked ? "You've voted; tap the other one to change your mind." : "Which is better? Tap one."}
        </span>
      </p>
      <div className="grid grid-cols-2 gap-3">
        {[a, b].map((side) => {
          const on = picked === side.id;
          return (
            <button
              key={side.id}
              type="button"
              aria-pressed={on}
              disabled={busy}
              onClick={() => vote(side.id)}
              className={`min-w-0 rounded-lg border-2 bg-[#fffdf8] p-1.5 text-left transition ${
                on ? "border-stamp" : "border-ink/10 hover:border-ink/40"
              }`}
            >
              {side.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={side.url} alt={`Postcard from ${side.city}`} className="aspect-[3/2] w-full rounded object-cover" />
              ) : (
                <span className="flex aspect-[3/2] w-full items-center justify-center rounded bg-paper-deep text-xs text-ink-soft">
                  No photo
                </span>
              )}
              <span className="mt-1 block truncate text-sm font-medium">
                {on && "✓ "}
                {side.city}
              </span>
              <span className="block truncate text-xs text-ink-soft">from {side.sender}</span>
            </button>
          );
        })}
      </div>
      <p className="text-xs text-ink-soft">
        {voted} of {needed} voted. The winner goes above once everyone has.
      </p>
      {error && <p className="error">{error}</p>}
    </div>
  );
}
