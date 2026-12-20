"use client";

/** "Sent from a different country": the card is from one place but was posted in another. */
export function PostedElsewhereField({ checked, onChange }: { checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="mt-2 flex cursor-pointer items-start gap-2 text-sm">
      <input type="checkbox" className="mt-0.5" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        Sent from a different country
        <span className="block text-xs text-ink-soft">
          Say, you couldn&apos;t post it on the trip. Keep the place the card is from, and put the day you posted it.
          Its km and days still count, but it can&apos;t be the fastest or slowest card.
        </span>
      </span>
    </label>
  );
}
