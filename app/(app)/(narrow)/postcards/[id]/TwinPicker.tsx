"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { setTwin } from "./rating-actions";

/**
 * For a card's sender: "this is the same card as another one I sent". The copy
 * isn't rated on its own; it shows the original's score, and the mountain shows
 * the card once.
 */
export function TwinPicker({
  cardId,
  value,
  choices,
}: {
  cardId: string;
  value: string | null; // the original this card is a copy of
  choices: { id: string; label: string }[]; // your other arrived cards that can be an original
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(sameAs: string | null) {
    setBusy(true);
    setError(null);
    const { error } = await setTwin(cardId, sameAs);
    setBusy(false);
    if (error) return setError(error);
    router.refresh();
  }

  return (
    <details className="card group" open={!!value}>
      <summary className="cursor-pointer list-none text-sm font-medium">
        Sent this exact card to someone else too?
        <span className="ml-1 text-ink-soft group-open:hidden">▸</span>
      </summary>
      <div className="mt-3 space-y-2">
        <p className="text-sm text-ink-soft">
          Pick the other one and they count as one card: it&apos;s rated once, there, and goes on the mountain once.
        </p>
        <select
          className="input"
          value={value ?? ""}
          disabled={busy}
          onChange={(e) => change(e.target.value || null)}
          aria-label="Same card as"
        >
          <option value="">No, this one is its own card</option>
          {choices.map((c) => (
            <option key={c.id} value={c.id}>
              Same card as {c.label}
            </option>
          ))}
        </select>
        {error && <p className="error">{error}</p>}
      </div>
    </details>
  );
}
