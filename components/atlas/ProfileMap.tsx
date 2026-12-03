"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AtlasPanel } from "@/components/atlas/AtlasPanel";
import { FlatMap } from "@/components/atlas/FlatMap";
import { deriveAtlas, type MapCard, type Selection } from "@/lib/atlas";
import type { MemberWithAvatar } from "@/lib/types";

/** One member's map: where the cards they sent were posted from, or where the cards they received came from (#78). */
export function ProfileMap({
  cards,
  member,
  members,
}: {
  cards: MapCard[]; // cards this member sent, or received
  member: MemberWithAvatar;
  members: MemberWithAvatar[];
}) {
  const [selection, setSelection] = useState<Selection | null>(null);
  const membersById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const atlas = useMemo(() => deriveAtlas(cards, [member], null), [cards, member]);

  // A profile has two of these, far down the page, and each draws the whole world: only
  // draw one once it's nearly on screen, so the page opens quickly. It stays once drawn.
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el || near) return;
    const observer = new IntersectionObserver((seen) => seen.some((s) => s.isIntersecting) && setNear(true), {
      rootMargin: "400px 0px",
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [near]);

  return (
    <div
      ref={box}
      className="relative aspect-[4/3] max-h-[60vh] w-full overflow-hidden rounded-2xl border border-ink/10 bg-[#f3ede1] sm:aspect-[2/1]"
    >
      {near && (
        <FlatMap
          cards={atlas.located}
          cities={atlas.cities}
          sentFrom={atlas.sentFrom}
          homes={atlas.homes}
          members={[member]}
          membersById={membersById}
          filterId={null}
          selection={selection}
          onSelect={setSelection}
          showArcs={false}
        />
      )}
      {selection && (
        <AtlasPanel
          selection={selection}
          onSelect={setSelection}
          onClose={() => setSelection(null)}
          cards={atlas.located}
          cities={atlas.cities}
          membersById={membersById}
        />
      )}
    </div>
  );
}
