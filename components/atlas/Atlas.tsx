"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { AtlasPanel } from "@/components/atlas/AtlasPanel";
import { FlatMap } from "@/components/atlas/FlatMap";
import { MemberFilter } from "@/components/atlas/MemberFilter";
import { ReplayBar, ReplayDate, useReplay } from "@/components/atlas/Replay";
import { deriveAtlas, type MapCard, type Selection } from "@/lib/atlas";
import { useFlagColors } from "@/lib/flagColors";
import { COLOURFUL, PLAIN } from "@/lib/mapStyle";
import type { MemberWithAvatar } from "@/lib/types";

// three.js is big and browser-only — load it only when someone opens the globe.
const GlobeView = dynamic(() => import("@/components/atlas/GlobeView"), {
  ssr: false,
  loading: () => (
    <div className="absolute inset-0 flex items-center justify-center text-sm text-ink-soft">Spinning up the globe…</div>
  ),
});

type View = "flat" | "globe";
// v2: the globe became the default, so earlier saved choices start fresh.
const VIEW_KEY = "atlas-view-v2";
// "-v3": new defaults (plain map, routes, names, dots) apply to everyone once.
const ROUTES_KEY = "atlas-routes-v3";
const COLOUR_KEY = "atlas-colour-v3";
const FLAG_ROUTES_KEY = "atlas-flag-routes";
const HOUSES_KEY = "atlas-houses-v3";
const NAMES_KEY = "atlas-names-v3";

function readPref(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function savePref(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

export function Atlas({ cards, members }: { cards: MapCard[]; members: MemberWithAvatar[] }) {
  const [view, setView] = useState<View | null>(null); // null until the saved choice is read
  const [showRoutes, setShowRoutes] = useState(true);
  const [colourful, setColourful] = useState(false);
  const [flagRoutes, setFlagRoutes] = useState(true); // routes in the origin flag's colours
  const [houses, setHouses] = useState(false); // home markers as round dots (or little houses)
  const [names, setNames] = useState(true); // place names (they never overlap; see FlatMap)
  const [optionsOpen, setOptionsOpen] = useState(false);
  const optionsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!optionsOpen) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !optionsRef.current?.contains(e.target as Node)) setOptionsOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [optionsOpen]);
  const [filterId, setFilterId] = useState<string | null>(null);
  // With a person selected: show the cards they sent, received, or both.
  const [directions, setDirections] = useState({ sent: true, received: true });
  // ...and optionally only the cards between them and one other person (#89)
  const [otherId, setOtherId] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);

  // Remember view, routes and colour per device.
  useEffect(() => {
    setView(readPref(VIEW_KEY) === "flat" ? "flat" : "globe");
    setShowRoutes(readPref(ROUTES_KEY) !== "0");
    setColourful(readPref(COLOUR_KEY) === "1");
    setFlagRoutes(readPref(FLAG_ROUTES_KEY) !== "0");
    setHouses(readPref(HOUSES_KEY) === "1");
    setNames(readPref(NAMES_KEY) !== "0");
  }, []);
  function changeView(v: View) {
    setView(v);
    savePref(VIEW_KEY, v);
  }
  function toggleRoutes() {
    const next = !showRoutes;
    setShowRoutes(next);
    savePref(ROUTES_KEY, next ? "1" : "0");
    if (!next && selection?.kind === "card") setSelection(null); // its route just disappeared
  }
  function toggleNames() {
    const next = !names;
    setNames(next);
    savePref(NAMES_KEY, next ? "1" : "0");
  }
  function toggleHouses() {
    const next = !houses;
    setHouses(next);
    savePref(HOUSES_KEY, next ? "1" : "0");
  }
  function toggleFlagRoutes() {
    const next = !flagRoutes;
    setFlagRoutes(next);
    savePref(FLAG_ROUTES_KEY, next ? "1" : "0");
  }
  function toggleColour() {
    const next = !colourful;
    setColourful(next);
    savePref(COLOUR_KEY, next ? "1" : "0");
  }

  const replay = useReplay(cards);
  const shownCards = replay.active ? replay.replayCards : cards;

  const membersById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const atlas = useMemo(
    () => deriveAtlas(shownCards, members, filterId, directions, otherId),
    [shownCards, members, filterId, directions, otherId],
  );

  function selectPerson(id: string | null) {
    setFilterId(id);
    setDirections({ sent: true, received: true }); // each new person starts with both
    setOtherId(null);
    setSelection(null);
  }
  function selectOther(id: string | null) {
    setOtherId(id);
    setDirections({ sent: true, received: true });
    setSelection(null);
  }
  function toggleDirection(which: "sent" | "received") {
    setDirections((d) => {
      const next = { ...d, [which]: !d[which] };
      // Never both off — unticking the last one switches to the other instead.
      return next.sent || next.received ? next : { sent: which === "received", received: which === "sent" };
    });
    setSelection(null);
  }
  const person = filterId ? membersById.get(filterId) : undefined;
  const other = otherId ? membersById.get(otherId) : undefined;
  const routeColors = useFlagColors(
    atlas.located.map((c) => c.from_country_code),
    flagRoutes,
  );

  // With a "With:" pair picked, everything else goes, not just fades (#92): only the cards
  // between the two, the towns those came from, and the two people's houses.
  const { shownLocated, shownCities, shownMembers, shownHomes } = useMemo(() => {
    if (!filterId || !otherId)
      return { shownLocated: atlas.located, shownCities: atlas.cities, shownMembers: members, shownHomes: atlas.homes };
    const pair = new Set([filterId, otherId]);
    const inPair = (c: MapCard) => atlas.roles.get(c.id) !== "other";
    return {
      shownLocated: atlas.located.filter(inPair),
      shownCities: atlas.cities
        .map((c) => ({ ...c, cards: c.cards.filter(inPair) }))
        .filter((c) => c.cards.length > 0),
      shownMembers: members.filter((m) => pair.has(m.id)),
      shownHomes: new Map([...atlas.homes].filter(([, m]) => pair.has(m.id))),
    };
  }, [atlas, members, filterId, otherId]);

  const oldHomesShown = filterId ? atlas.oldHomes.filter((o) => o.member.id === filterId) : [];
  const oldHomeCountriesShown = new Map([...atlas.oldHomeCountries].filter(([, m]) => m.id === filterId));

  const layerProps = {
    cards: shownLocated,
    cities: shownCities,
    sentFrom: atlas.sentFrom,
    homes: shownHomes,
    // Old addresses only for the person you've picked — otherwise they crowd the map.
    oldHomes: oldHomesShown,
    oldHomeCountries: oldHomeCountriesShown,
    showNames: names,
    // Pulsing "on its way" rings only in the replay (history) — never live, no spoilers.
    awaiting: replay.active ? atlas.awaiting : undefined,
    members: shownMembers,
    membersById,
    filterId,
    roles: atlas.roles,
    involvedMembers: atlas.involvedMembers,
    focusCities: atlas.focusCities,
    selection,
    onSelect: setSelection,
    // Routes show when ticked, during the replay, and whenever a person is selected.
    showArcs: showRoutes || replay.active || filterId !== null,
    mapStyle: colourful ? COLOURFUL : PLAIN,
    routeColors: flagRoutes ? routeColors : undefined,
    homeStyle: houses ? ("house" as const) : ("dot" as const),
    // Replay: how far along its route each card is, so routes grow in real travel time.
    progress: replay.active ? replay.progress : undefined,
  };

  // The replay runs on the flat map (routes grow far more smoothly there);
  // Done puts back whichever view you had.
  const [viewBeforeReplay, setViewBeforeReplay] = useState<View | null>(null);
  function startReplay() {
    setSelection(null);
    setViewBeforeReplay(view);
    setView("flat"); // not saved as your preference
    replay.start();
  }
  function stopReplay() {
    replay.stop();
    if (viewBeforeReplay) setView(viewBeforeReplay);
    setViewBeforeReplay(null);
  }
  const replayBar = { ...replay, stop: stopReplay };

  return (
    <div className="space-y-3">
      <MemberFilter members={members} value={filterId} onChange={selectPerson} />

      {person && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-ink-soft">Show:</span>
          <DirectionToggle
            checked={directions.sent}
            onChange={() => toggleDirection("sent")}
            label={other ? `Sent to ${other.display_name}` : `Sent by ${person.display_name}`}
            count={atlas.sentCount}
            sample={<line x1="2" y1="4" x2="22" y2="4" stroke={person.color} strokeWidth="3" strokeLinecap="round" />}
          />
          <DirectionToggle
            checked={directions.received}
            onChange={() => toggleDirection("received")}
            label={other ? `Received from ${other.display_name}` : `Received by ${person.display_name}`}
            count={atlas.receivedCount}
            sample={
              <line x1="2" y1="4" x2="22" y2="4" stroke="#2a2622" strokeWidth="3" strokeLinecap="round" strokeDasharray="0.1 5" />
            }
          />
          <button type="button" onClick={() => selectPerson(null)} className="ml-1 font-medium text-stamp hover:underline">
            Show all
          </button>
        </div>
      )}

      {/* Narrow it to the cards between this person and one other (#89) */}
      {person && (
        <div className="flex flex-wrap items-center gap-1.5 text-sm">
          <span className="mr-0.5 text-ink-soft">With:</span>
          {[null, ...members.filter((m) => m.id !== person.id)].map((m) => {
            const active = (m?.id ?? null) === otherId;
            return (
              <button
                key={m?.id ?? "anyone"}
                type="button"
                aria-pressed={active}
                onClick={() => selectOther(m?.id ?? null)}
                className={`rounded-full border px-3 py-1 font-medium transition ${
                  active ? "text-white" : "border-ink/15 bg-white/70 text-ink-soft hover:bg-white hover:text-ink"
                } ${active && !m ? "border-ink bg-ink" : ""}`}
                style={active && m ? { background: m.color, borderColor: m.color } : undefined}
              >
                {m ? m.display_name : "Anyone"}
              </button>
            );
          })}
        </div>
      )}

      {/* The map as a print taped into the journal (tape only from tablet size up). The extra
          room above keeps the tape off the name chips (#87). */}
      <div className="relative sm:mt-6">
        <span className="tape tape-tl hidden sm:block" aria-hidden="true" />
        <span className="tape tape-tr hidden sm:block" aria-hidden="true" />
      <div
        className={`relative -mx-4 aspect-square max-h-[72vh] overflow-hidden border-y border-ink/10 shadow-sm sm:mx-0 sm:aspect-auto sm:h-[620px] sm:max-h-none sm:rounded-[3px] sm:border-[8px] sm:border-[#fffdf8] sm:shadow-[0_2px_4px_rgb(42_38_34/0.12),0_24px_44px_-24px_rgb(42_38_34/0.55)] lg:h-[calc(100dvh-13rem)] lg:min-h-[560px] ${
          view === "globe" ? "bg-[radial-gradient(circle_at_50%_45%,#f8f3ea_0%,#ece3d2_70%)]" : "bg-[#f3ede1]"
        }`}
      >
        {view === "flat" && <FlatMap {...layerProps} />}
        {view === "globe" && <GlobeView {...layerProps} />}

        {view && (
          <div className="absolute right-3 top-3 z-[6] flex items-start gap-2">
            {replay.available && !replay.active && (
              <button
                type="button"
                onClick={startReplay}
                title="Replay every postcard's journey, in real travel time"
                className="flex items-center gap-1.5 rounded-full border border-ink/10 bg-white/90 py-1.5 pl-2.5 pr-3 text-sm font-medium shadow-sm backdrop-blur transition hover:bg-white"
              >
                <svg viewBox="0 0 24 24" className="size-3.5" fill="currentColor" aria-hidden="true">
                  <path d="M7 5v14l12-7z" />
                </svg>
                Replay
              </button>
            )}
            {/* Everything else lives in one "Map options" panel, so nothing piles up */}
            <div ref={optionsRef} className="relative">
              <button
                type="button"
                onClick={() => setOptionsOpen((o) => !o)}
                aria-expanded={optionsOpen}
                aria-controls="map-options"
                className={`flex items-center gap-1.5 rounded-full border py-1.5 pl-2.5 pr-3 text-sm font-medium shadow-sm backdrop-blur transition ${
                  optionsOpen ? "border-ink bg-ink text-paper" : "border-ink/10 bg-white/90 hover:bg-white"
                }`}
              >
                <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m12 3 9 5-9 5-9-5 9-5Z" />
                  <path d="m3 13 9 5 9-5" />
                </svg>
                Map options
              </button>
              {optionsOpen && (
                <div
                  id="map-options"
                  role="group"
                  aria-label="Map options"
                  className="absolute right-0 top-full mt-2 w-64 space-y-0.5 rounded-[8px] border border-ink/10 bg-[#fffdf8] p-1.5 shadow-[0_12px_32px_-12px_rgb(42_38_34/0.45)]"
                >
                  {!replay.active && (
                    <OptionRow checked={showRoutes} onChange={toggleRoutes} label="Routes" hint="Lines from where each card was posted" />
                  )}
                  {(showRoutes || replay.active || filterId !== null) && (
                    <OptionRow checked={flagRoutes} onChange={toggleFlagRoutes} label="Flag colours" hint="Colour routes like the flag they came from" />
                  )}
                  <OptionRow checked={names} onChange={toggleNames} label="Names" hint="Names of places and people" />
                  <OptionRow checked={houses} onChange={toggleHouses} label="Houses" hint="Homes as houses with photos, or dots" />
                  <OptionRow checked={colourful} onChange={toggleColour} label="Colourful map" hint="A colour per country, or plain paper" />
                </div>
              )}
            </div>
          </div>
        )}
        {replay.active && <ReplayDate date={replay.date} />}

        <div
          className={`absolute bottom-3 left-3 z-[5] flex rounded-full border border-ink/10 bg-white/90 p-0.5 text-sm font-medium shadow-sm backdrop-blur ${
            replay.active ? "hidden" : ""
          }`}
        >
          {(["globe", "flat"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => changeView(v)}
              aria-pressed={view === v}
              className={`rounded-full px-3.5 py-1.5 transition ${view === v ? "bg-ink text-paper" : "text-ink-soft hover:text-ink"}`}
            >
              {v === "flat" ? "Map" : "Globe"}
            </button>
          ))}
        </div>

        {selection && (
          <AtlasPanel
            selection={selection}
            onSelect={setSelection}
            onClose={() => setSelection(null)}
            cards={shownLocated}
            cities={shownCities}
            membersById={membersById}
          />
        )}
      </div>
      </div>

      {replay.active && (
        <ReplayBar
          replay={replayBar}
          postcards={atlas.visibleCards.filter((c) => c.status === "received").length}
          countries={atlas.countryCount}
        />
      )}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-ink-soft">
        <span className="font-medium text-ink">
          {atlas.countryCount} {atlas.countryCount === 1 ? "country" : "countries"}
          {person ? ` · ${person.display_name}${other ? ` and ${other.display_name}` : ""}` : ""}
        </span>
        <span className="flex items-center gap-1.5">
          <svg width="16" height="12" aria-hidden="true">
            <defs>
              <pattern id="legend-hatch" patternUnits="userSpaceOnUse" width="3" height="3" patternTransform="rotate(45)">
                <line x1="0" y1="0" x2="0" y2="3" stroke="#2a2622" strokeOpacity="0.35" strokeWidth="0.9" />
              </pattern>
            </defs>
            <rect width="16" height="12" rx="2" fill="#efd5ab" />
            {view === "flat" && <rect width="16" height="12" rx="2" fill="url(#legend-hatch)" />}
          </svg>
          Sent from
        </span>
        <span className="flex items-center gap-1.5">
          <span className="flex -space-x-1">
            {members.slice(0, 4).map((m) => (
              <span key={m.id} className="size-3 rounded-full ring-1 ring-white" style={{ background: m.color }} />
            ))}
          </span>
          Home countries
        </span>
        {oldHomesShown.length > 0 && (
          <span className="flex items-center gap-1.5">
            <span
              className="h-3 w-4 rounded-sm border border-ink/25"
              style={{
                background:
                  view === "flat"
                    ? "repeating-linear-gradient(45deg, #2a262299 0 1.5px, transparent 1.5px 4px)"
                    : "#2a262233",
              }}
            />
            Old addresses
          </span>
        )}
        {replay.active && (
          <span className="flex items-center gap-1.5">
            <svg width="14" height="14" aria-hidden="true">
              <circle cx="7" cy="7" r="3" fill="#2a2622" />
              <circle cx="7" cy="7" r="6" fill="none" stroke="#2a2622" strokeOpacity="0.4" />
            </svg>
            Pulsing = a postcard was on its way
          </span>
        )}
        {!filterId && (
          <span className="hidden sm:inline">
            {replay.active
              ? "Dashed = in the post · solid = delivered"
              : showRoutes
                ? "Click a route to open its postcard"
                : "Tick Routes, or pick a person above, to see routes"}{" "}
            · more in Map options
          </span>
        )}
      </div>
    </div>
  );
}

/** "✓ Sent by Ana (3)" — picks which of the selected person's routes are highlighted. */
function DirectionToggle({
  checked,
  onChange,
  label,
  count,
  sample,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
  count: number;
  sample: React.ReactNode;
}) {
  return (
    <label
      className={`flex cursor-pointer select-none items-center gap-2 rounded-full border py-1 pl-2 pr-3 transition ${
        checked ? "border-ink/30 bg-white text-ink" : "border-ink/10 bg-white/50 text-ink-soft"
      }`}
    >
      <input type="checkbox" checked={checked} onChange={onChange} className="peer sr-only" />
      <span
        aria-hidden="true"
        className={`flex size-4 items-center justify-center rounded border text-[11px] leading-none peer-focus-visible:ring-2 peer-focus-visible:ring-stamp ${
          checked ? "border-ink bg-ink text-paper" : "border-ink/30 bg-white"
        }`}
      >
        {checked ? "✓" : ""}
      </span>
      <svg width="24" height="8" aria-hidden="true" className={checked ? "" : "opacity-40"}>
        {sample}
      </svg>
      {label}
      <span className="tabular-nums text-ink-soft">({count})</span>
    </label>
  );
}

/** One line in the "Map options" panel: name, a short explanation, and a switch. */
function OptionRow({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
  hint: string;
}) {
  return (
    <label className="flex cursor-pointer select-none items-center gap-3 rounded-[6px] px-2.5 py-2 transition hover:bg-paper">
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{label}</span>
        <span className="block text-xs text-ink-soft">{hint}</span>
      </span>
      <input type="checkbox" checked={checked} onChange={onChange} className="peer sr-only" />
      {/* Switch */}
      <span
        aria-hidden="true"
        className={`relative h-5 w-9 shrink-0 rounded-full transition peer-focus-visible:ring-2 peer-focus-visible:ring-stamp ${
          checked ? "bg-ink" : "bg-ink/20"
        }`}
      >
        <span className={`absolute top-0.5 size-4 rounded-full bg-white shadow transition-all ${checked ? "left-[18px]" : "left-0.5"}`} />
      </span>
    </label>
  );
}
