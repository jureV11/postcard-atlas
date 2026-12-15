"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { geoGraticule10, geoNaturalEarth1, geoPath } from "d3-geo";
import { select } from "d3-selection";
import "d3-transition";
import { zoom as d3zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from "d3-zoom";
import type { FeatureCollection } from "geojson";
import type { CityGroup, LocatedMapCard, OldHome, RouteRole, Selection } from "@/lib/atlas";
import { TERRITORY_CODES } from "@/lib/continents";
import { countryKeyFromAlpha2, countryKeyFromFeature } from "@/lib/countries";
import { PLAIN, type MapStyle } from "@/lib/mapStyle";
import { destinationOf, type MemberWithAvatar } from "@/lib/types";
import { loadGlobeWorld, loadWorld, type Country } from "@/lib/world";
import { BIRD, isWater, LOST_AT, lostMarkup } from "./bird";
import { HOUSE_PATH, HOUSE_WINDOW, initialOf } from "./house";

const LABEL_HALO = "#fbf8f2";
const INK = "#2a2622";
const HOME_R = 9; // screen px, roughly a home marker's half-height
const HOUSE_SCALE = 0.95; // house marker size (1 = 22px tall)
const CITY_R = 3.5;
const SMALL_COUNTRY_PX2 = 60; // countries smaller than this on screen get a highlight circle
// Territories (Gibraltar, Guadeloupe…) never get one: the circle read as a country (#93).
const TERRITORY_KEYS = new Set(TERRITORY_CODES.map(countryKeyFromAlpha2));
// Zoomed out, the lighter (globe) outlines are drawn: they differ from the full ones by
// less than a pixel there and are far quicker to redraw while dragging. Full detail up close.
const DETAIL_ZOOM = 6;

export function FlatMap({
  cards,
  cities,
  sentFrom,
  homes,
  oldHomes = [],
  oldHomeCountries,
  members,
  membersById,
  filterId,
  selection,
  onSelect,
  awaiting,
  showArcs = true,
  mapStyle = PLAIN,
  roles,
  involvedMembers,
  focusCities,
  progress,
  routeColors,
  homeStyle = "house",
  showNames = false,
}: {
  /** Names next to pins. Off by default: the map gets crowded. Selected things are always named. */
  showNames?: boolean;
  /** Home markers: little houses with their photo, or the classic round dots. */
  homeStyle?: "house" | "dot";
  /** Flag routes: colours of each origin country's flag (lower-case code → colours). */
  routeColors?: Map<string, string[]>;
  /** Replay: how far along its route each card is (0–1). Routes are drawn that far. */
  progress?: Map<string, number>;
  mapStyle?: MapStyle;
  /** With a person selected: which cards they sent ("out"), received ("in"), or neither ("other"). */
  roles?: Map<string, RouteRole>;
  involvedMembers?: Set<string>;
  focusCities?: Set<string>;
  cards: LocatedMapCard[];
  cities: CityGroup[];
  sentFrom: Set<string>;
  homes: Map<string, MemberWithAvatar>;
  /** Addresses people used to live at that a delivered card went to. */
  oldHomes?: OldHome[];
  oldHomeCountries?: Map<string, MemberWithAvatar>;
  members: MemberWithAvatar[];
  membersById: Map<string, MemberWithAvatar>;
  filterId: string | null;
  selection: Selection | null;
  onSelect: (s: Selection | null) => void;
  awaiting?: Set<string>;
  showArcs?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const zoomRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const fittedOnce = useRef(false);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [world, setWorld] = useState<Country[] | null>(null);
  const [lightWorld, setLightWorld] = useState<Country[] | null>(null);
  const [t, setT] = useState<ZoomTransform>(zoomIdentity);
  const frame = useRef(0);

  useEffect(() => {
    loadWorld("50m").then(setWorld);
    loadGlobeWorld().then(setLightWorld);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) setSize({ w: Math.round(width), h: Math.round(height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { projection, landBounds } = useMemo(() => {
    if (!size || !world) return { projection: null, landBounds: null };
    const land: FeatureCollection = { type: "FeatureCollection", features: world };
    const projection = geoNaturalEarth1().fitExtent(
      [
        [8, 8],
        [size.w - 8, size.h - 8],
      ],
      land,
    );
    const [[x0, y0], [x1, y1]] = geoPath(projection).bounds(land);
    return {
      projection,
      landBounds: [
        [x0 - 8, y0 - 8],
        [x1 + 8, y1 + 8],
      ] as [[number, number], [number, number]],
    };
  }, [size, world]);

  const project = useCallback(
    (lng: number, lat: number): [number, number] | null => (projection ? projection([lng, lat]) : null),
    [projection],
  );

  const countryPaths = useMemo(() => {
    if (!projection || !world) return [];
    const path = geoPath(projection);
    return world.map((f, i) => {
      const d = path(f) ?? "";
      const light = lightWorld?.[i];
      return {
        id: `${f.id ?? f.properties.name}-${i}`,
        key: countryKeyFromFeature(f),
        name: f.properties.name,
        colorIndex: f.properties.colorIndex,
        d,
        // Same countries in the same order (both from the 50m file)
        dLight: light && light.properties.name === f.properties.name ? (path(light) ?? d) : d,
        area: path.area(f),
        centroid: path.centroid(f),
      };
    });
  }, [projection, world, lightWorld]);

  const graticule = useMemo(() => (projection ? (geoPath(projection)(geoGraticule10()) ?? "") : ""), [projection]);
  const sphere = useMemo(() => (projection ? (geoPath(projection)({ type: "Sphere" }) ?? "") : ""), [projection]);

  // Birds only fly for people who haven't asked their OS to reduce motion.
  const [reducedMotion, setReducedMotion] = useState(false);
  useEffect(() => {
    setReducedMotion(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  // Members with a card in the current view (for dimming when filtered).
  // Members to keep bright when a person is selected (them + whoever they swapped cards with).
  const involved = useMemo(() => {
    const s = new Set<string>(involvedMembers ?? []);
    if (filterId) s.add(filterId);
    if (!involvedMembers) {
      for (const c of cards) {
        s.add(c.sender_id);
        s.add(c.recipient_id);
      }
    }
    awaiting?.forEach((id) => s.add(id));
    return s;
  }, [cards, filterId, awaiting, involvedMembers]);

  const arcs = useMemo(() => {
    if (!showArcs) return [];
    // Faded routes first, so the selected person's routes are drawn on top.
    const ordered = roles
      ? [...cards].sort((a, b) => Number(roles.get(a.id) !== "other") - Number(roles.get(b.id) !== "other"))
      : cards;
    return ordered.flatMap((c, i) => {
      const recipient = membersById.get(c.recipient_id);
      const sender = membersById.get(c.sender_id);
      if (!recipient) return [];
      const a = project(c.from_lng, c.from_lat);
      const to = destinationOf(c, recipient)!; // the address it was sent to
      const b = project(to.lng, to.lat);
      if (!a || !b) return [];
      const [x1, y1] = a;
      const [x2, y2] = b;
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy);
      if (len < 1) return []; // sent from the recipient's own city
      // Bend the line upward into an arc, more for longer distances.
      let nx = -dy / len;
      let ny = dx / len;
      if (ny > 0) {
        nx = -nx;
        ny = -ny;
      }
      const bend = len * 0.22;
      const cx = (x1 + x2) / 2 + nx * bend;
      const cy = (y1 + y2) / 2 + ny * bend;
      // Bird flight time: longer routes take longer, within reason.
      const duration = Math.min(9, Math.max(3, len / 70));
      // Lost in the post: drawn part-way, ending where it went missing (sea or land).
      let lost: { d: string; x: number; y: number; water: boolean } | null = null;
      if (c.status === "lost") {
        const part = partialCurve({ x1, y1, cx, cy, x2, y2 }, LOST_AT);
        const at = projection?.invert?.([part.x, part.y]);
        lost = { d: part.d, x: part.x, y: part.y, water: !!at && isWater(world, at as [number, number]) };
      }
      return [
        {
          card: c,
          color: sender?.color ?? INK,
          d: `M${x1},${y1} Q${cx},${cy} ${x2},${y2}`,
          curve: { x1, y1, cx, cy, x2, y2 },
          lost,
          end: [x2, y2] as const,
          angle: (Math.atan2(y2 - cy, x2 - cx) * 180) / Math.PI,
          duration,
          delay: (i * 1.7) % duration, // stagger so the birds don't fly in formation
        },
      ];
    });
  }, [cards, membersById, project, showArcs, roles, projection, world]);

  // ─── Zoom & pan ──────────────────────────────────────────────────────────
  useEffect(() => {
    const svg = svgRef.current;
    if (!size || !svg || !landBounds) return;
    const z = d3zoom<SVGSVGElement, unknown>()
      .scaleExtent([1, 60])
      // Default is 0px, so the slightest wobble turns a tap into a drag and eats the click.
      .clickDistance(6)
      .tapDistance(12)
      .extent([
        [0, 0],
        [size.w, size.h],
      ])
      // Can't pan past the edge of the land into blank space.
      .translateExtent(landBounds)
      // At most one redraw per screen frame, however fast the wheel or touch events come
      .on("zoom", (e: { transform: ZoomTransform }) => {
        cancelAnimationFrame(frame.current);
        frame.current = requestAnimationFrame(() => setT(e.transform));
      })
      // Birds and marching routes pause while the map moves, so the browser only redraws once per frame
      .on("start", () => {
        svg.pauseAnimations();
        svg.classList.add("map-moving");
      })
      .on("end", () => {
        svg.unpauseAnimations();
        svg.classList.remove("map-moving");
      });
    const sel = select(svg);
    sel.call(z);
    zoomRef.current = z;
    return () => {
      sel.on(".zoom", null);
      cancelAnimationFrame(frame.current);
    };
  }, [size, landBounds]);

  /** Zoom so every visible card and relevant home fits on screen. */
  const fitTransform = useCallback((): ZoomTransform => {
    if (!size) return zoomIdentity;
    const pts: [number, number][] = [];
    for (const c of cities) {
      if (filterId && focusCities && !focusCities.has(c.key)) continue; // zoom to the selected person's routes
      const p = project(c.lng, c.lat);
      if (p) pts.push(p);
    }
    for (const m of members) {
      if (filterId && !involved.has(m.id)) continue;
      const p = project(m.home_lng, m.home_lat);
      if (p) pts.push(p);
    }
    if (!pts.length) return zoomIdentity;

    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const bw = Math.max(maxX - minX, 60);
    const bh = Math.max(maxY - minY, 60);
    const k = Math.min(Math.max(Math.min(size.w / (bw * 1.5), size.h / (bh * 1.5)), 1), 8);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    return zoomIdentity.translate(size.w / 2 - k * cx, size.h / 2 - k * cy).scale(k);
  }, [size, cities, members, filterId, involved, project, focusCities]);

  const zoomTo = useCallback(
    (target: ZoomTransform | ((cur: ZoomTransform) => ZoomTransform), ms = 600) => {
      const svg = svgRef.current;
      const z = zoomRef.current;
      if (!svg || !z) return;
      const sel = select(svg);
      const next = typeof target === "function" ? target(t) : target;
      if (ms === 0) sel.call(z.transform, next);
      else sel.transition().duration(ms).call(z.transform, next);
    },
    [t],
  );

  // Fit on first render, on resize and when the member filter changes.
  useEffect(() => {
    if (!projection) return;
    zoomTo(fitTransform(), fittedOnce.current ? 700 : 0);
    fittedOnce.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projection, filterId]);

  const k = t.k;
  const detailed = k >= DETAIL_ZOOM;
  const selectedCardId = selection?.kind === "card" ? selection.id : null;
  const selectedCity = selection?.kind === "city" ? selection.key : null;
  const selectedMember = selection?.kind === "member" ? selection.id : null;

  // Countries don't change while the map is dragged, so React leaves them alone then
  const countryLayer = useMemo(
    () =>
      countryPaths.map((c) => {
        const home = c.key ? homes.get(c.key) : undefined;
        const sent = c.key ? sentFrom.has(c.key) : false;
        const dimHome = !!filterId && !!home && !involved.has(home.id);
        const oldHome = !home && c.key ? oldHomeCountries?.get(c.key) : undefined;
        const dimOld = !!filterId && !!oldHome && !involved.has(oldHome.id);
        return (
          <g key={c.id}>
            <path
              d={detailed ? c.d : c.dLight}
              fill={home ? home.color : sent ? mapStyle.sentFrom : mapStyle.land(c.colorIndex)}
              fillOpacity={home ? (dimHome ? 0.22 : mapStyle.homeOpacity) : 1}
              stroke={sent && !home ? mapStyle.sentFromEdge : mapStyle.border}
              strokeOpacity={sent && !home ? 0.6 : 1}
              strokeWidth={0.6}
              vectorEffect="non-scaling-stroke"
            >
              <title>{c.name}</title>
            </path>
            {oldHome && (
              <path
                d={detailed ? c.d : c.dLight}
                fill={`url(#old-home-${oldHome.id})`}
                opacity={dimOld ? 0.3 : 1}
                pointerEvents="none"
              />
            )}
            {sent && !oldHome && <path d={detailed ? c.d : c.dLight} fill="url(#hatch)" pointerEvents="none" />}
          </g>
        );
      }),
    [countryPaths, detailed, homes, sentFrom, filterId, involved, oldHomeCountries, mapStyle],
  );

  // Labels: outlined text that stays the same size on screen.
  const label = (x: number, y: number, text: string, opts?: { bold?: boolean; dx?: number; dy?: number }) => (
    <text
      x={x + (opts?.dx ?? CITY_R + 4) / k}
      y={y + (opts?.dy ?? 4) / k}
      fontSize={11 / k}
      fontWeight={opts?.bold ? 600 : 500}
      fill={INK}
      stroke={LABEL_HALO}
      strokeWidth={3 / k}
      strokeLinejoin="round"
      paintOrder="stroke"
      pointerEvents="none"
      className="select-none"
    >
      {text}
    </text>
  );

  // Names: everything that could have one, most important first. Each is placed
  // only if it doesn't overlap a name already placed or another pin; selected
  // things are always shown. Checked in screen pixels, so it works at any zoom.
  type Candidate = { key: string; x: number; y: number; text: string; bold?: boolean; dx: number; rank: number; force: boolean };
  const candidates: Candidate[] = [];
  const pinBoxes: [number, number, number, number][] = []; // x0, y0, x1, y1 in screen px
  const houseDx = homeStyle === "house" ? 13 : 9.5;
  for (const m of members) {
    const p = project(m.home_lng, m.home_lat);
    if (!p) continue;
    const sel = m.id === selectedMember;
    const dim = !!filterId && !involved.has(m.id);
    candidates.push({ key: `m-${m.id}`, x: p[0], y: p[1], text: `${m.display_name} · ${m.home_city}`, bold: true, dx: houseDx, rank: dim ? 5 : 1, force: sel });
    pinBoxes.push([t.applyX(p[0]) - 10, t.applyY(p[1]) - 12, t.applyX(p[0]) + 10, t.applyY(p[1]) + 10]);
  }
  for (const c of cities) {
    const p = project(c.lng, c.lat);
    if (!p) continue;
    const sel = c.key === selectedCity;
    const faded = !!filterId && !!focusCities && !focusCities.has(c.key);
    candidates.push({ key: `c-${c.key}`, x: p[0], y: p[1], text: c.name, dx: 13, rank: faded ? 6 : 2, force: sel });
    pinBoxes.push([t.applyX(p[0]) - 9, t.applyY(p[1]) - 7, t.applyX(p[0]) + 9, t.applyY(p[1]) + 7]);
  }
  for (const o of oldHomes) {
    const p = project(o.lng, o.lat);
    if (!p) continue;
    candidates.push({ key: `o-${o.key}`, x: p[0], y: p[1], text: `${o.member.display_name} · ${o.city} (before)`, dx: houseDx - 2, rank: 3, force: false });
    pinBoxes.push([t.applyX(p[0]) - 8, t.applyY(p[1]) - 9, t.applyX(p[0]) + 8, t.applyY(p[1]) + 8]);
  }
  const placedNames: Candidate[] = [];
  if (size) {
    const taken: [number, number, number, number][] = [];
    const hits = (b: [number, number, number, number]) => (o: [number, number, number, number]) =>
      b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1];
    for (const c of [...candidates].sort((a, b) => Number(b.force) - Number(a.force) || a.rank - b.rank)) {
      if (!c.force && !showNames) continue;
      const sx = t.applyX(c.x) + c.dx;
      const sy = t.applyY(c.y);
      const box: [number, number, number, number] = [sx - 2, sy - 8, sx + c.text.length * (c.bold ? 6.7 : 6.2) + 2, sy + 6];
      if (box[2] < 0 || box[0] > size.w || box[3] < 0 || box[1] > size.h) continue; // off screen
      const ownPin = pinBoxes.findIndex((b) => Math.abs((b[0] + b[2]) / 2 - t.applyX(c.x)) < 0.5 && Math.abs((b[1] + b[3]) / 2 - t.applyY(c.y)) < 3);
      const blocked = taken.some(hits(box)) || pinBoxes.some((b, i) => i !== ownPin && hits(box)(b));
      if (blocked && !c.force) continue;
      taken.push(box);
      placedNames.push(c);
    }
  }

  return (
    <div ref={containerRef} className="absolute inset-0">
      {!world && (
        <div className="absolute inset-0 flex items-center justify-center text-sm text-ink-soft">Unfolding the map…</div>
      )}
      {size && projection && (
        <svg
          ref={svgRef}
          width={size.w}
          height={size.h}
          className="block cursor-grab touch-none select-none active:cursor-grabbing"
          onClick={() => onSelect(null)}
        >
          <defs>
            <filter id="stamp-shadow" x="-50%" y="-50%" width="200%" height="200%">
              <feDropShadow dx="0" dy="0.8" stdDeviation="0.7" floodColor="#2a2622" floodOpacity="0.4" />
            </filter>
            {/* "Sent from" hatching: sized by the zoom so it stays fine and light on screen */}
            <pattern id="hatch" patternUnits="userSpaceOnUse" width={4 / k} height={4 / k} patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2={4 / k} stroke={INK} strokeOpacity="0.16" strokeWidth={1 / k} />
            </pattern>
            {/* Old-address countries: stripes in that person's colour */}
            {members.map((m) => (
              <pattern
                key={m.id}
                id={`old-home-${m.id}`}
                patternUnits="userSpaceOnUse"
                width={4 / k}
                height={4 / k}
                patternTransform="rotate(45)"
              >
                {/* Sized by the zoom so the stripes stay the same on screen */}
                <line x1="0" y1="0" x2="0" y2={4 / k} stroke={m.color} strokeOpacity="0.8" strokeWidth={1.8 / k} />
              </pattern>
            ))}
            {members.map((m) => (
              <clipPath key={m.id} id={`home-window-${m.id}`} clipPathUnits="userSpaceOnUse">
                <circle cx={HOUSE_WINDOW.cx} cy={HOUSE_WINDOW.cy} r={HOUSE_WINDOW.r} />
              </clipPath>
            ))}
          </defs>
          <g transform={t.toString()}>
            {mapStyle.ocean && <path d={sphere} fill={mapStyle.ocean} />}
            <path
              d={graticule}
              fill="none"
              stroke={mapStyle.graticule}
              strokeOpacity={mapStyle.graticuleOpacity}
              vectorEffect="non-scaling-stroke"
            />

            {countryLayer}

            {/* Tiny countries (islands, microstates) get a circle so they're visible at world zoom; territories don't */}
            {countryPaths.map((c) => {
              if (!c.key || c.area * k * k > SMALL_COUNTRY_PX2 || TERRITORY_KEYS.has(c.key)) return null;
              const home = homes.get(c.key) ?? oldHomeCountries?.get(c.key);
              const sent = sentFrom.has(c.key);
              if (!home && !sent) return null;
              const [x, y] = c.centroid;
              if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
              return (
                <circle
                  key={`halo-${c.id}`}
                  cx={x}
                  cy={y}
                  r={9 / k}
                  fill={home ? home.color : mapStyle.sentFrom}
                  fillOpacity={0.35}
                  stroke={home ? home.color : mapStyle.sentFromEdge}
                  strokeWidth={1.5 / k}
                  pointerEvents="none"
                />
              );
            })}

            {arcs.map((a) => {
              const selected = a.card.id === selectedCardId;
              const transit = a.card.status === "in_transit";
              // With a person selected: their sent cards solid, received cards dotted, the rest faded.
              const role = roles?.get(a.card.id);
              const faded = role === "other";
              const highlighted = role === "out" || role === "in";
              const opacity = faded ? 0.14 : selectedCardId && !selected ? 0.45 : 0.95;
              const flag = routeColors?.get(a.card.from_country_code.toLowerCase());

              if (a.lost) {
                return (
                  <g key={a.card.id}>
                    <path
                      d={a.lost.d}
                      fill="none"
                      stroke={INK}
                      strokeOpacity={faded ? 0.12 : 0.45}
                      strokeWidth={selected ? 2.5 : 1.6}
                      strokeDasharray="2 5"
                      strokeLinecap="round"
                      vectorEffect="non-scaling-stroke"
                      pointerEvents="none"
                    />
                    <g
                      transform={`translate(${a.lost.x},${a.lost.y}) scale(${(selected ? 2 : 1.7) / k})`}
                      opacity={faded ? 0.3 : 1}
                      pointerEvents="none"
                      dangerouslySetInnerHTML={{ __html: lostMarkup(a.color, a.lost.water) }}
                    />
                    <path
                      d={a.lost.d}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={16}
                      vectorEffect="non-scaling-stroke"
                      pointerEvents="stroke"
                      className="cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelect({ kind: "card", id: a.card.id });
                      }}
                    >
                      <title>
                        {membersById.get(a.card.sender_id)?.display_name} → {membersById.get(a.card.recipient_id)?.display_name}{" "}
                        (lost {a.lost.water ? "at sea" : "on the way"})
                      </title>
                    </path>
                  </g>
                );
              }

              // Replay: a card still in the post is drawn only as far as it has travelled,
              // with its bird at the tip.
              const p = progress?.get(a.card.id);
              if (p !== undefined && p < 1) {
                const part = partialCurve(a.curve, p);
                return (
                  <g key={a.card.id} pointerEvents="none">
                    {flag && <FlagGradient id={`route-${a.card.id}`} colours={flag} curve={a.curve} />}
                    {flag && <RouteCasing d={part.d} width={highlighted ? 3 : faded ? 1.5 : 2.5} opacity={opacity} />}
                    <path
                      d={part.d}
                      fill="none"
                      stroke={flag ? `url(#route-${a.card.id})` : a.color}
                      strokeWidth={highlighted ? 3 : faded ? 1.5 : 2.5}
                      strokeLinecap="round"
                      strokeOpacity={opacity}
                      vectorEffect="non-scaling-stroke"
                    />
                    {!faded && (
                      <g transform={`translate(${part.x},${part.y}) rotate(${part.angle}) scale(${1.5 / k})`}>
                        <Bird color={a.color} />
                      </g>
                    )}
                  </g>
                );
              }

              return (
                <g key={a.card.id}>
                  {flag && <FlagGradient id={`route-${a.card.id}`} colours={flag} curve={a.curve} />}
                  {flag && role !== "in" && (
                    <RouteCasing d={a.d} width={selected ? 3.5 : highlighted ? 3 : faded ? 1.5 : 2} opacity={opacity} />
                  )}
                  <path
                    d={a.d}
                    fill="none"
                    stroke={flag ? `url(#route-${a.card.id})` : a.color}
                    strokeWidth={selected ? 3.5 : highlighted ? 3 : faded ? 1.5 : 2}
                    strokeLinecap="round"
                    strokeOpacity={opacity}
                    strokeDasharray={role === "in" ? "0.1 6" : undefined}
                    vectorEffect="non-scaling-stroke"
                    className={transit && role !== "in" ? "arc-transit" : undefined}
                    pointerEvents="none"
                  />
                  <path
                    d="M0,0 L-7,-3.5 L-7,3.5 Z"
                    fill={flag ? flag[flag.length - 1] : a.color}
                    stroke={flag ? INK : undefined}
                    strokeOpacity={0.35}
                    strokeWidth={0.6}
                    fillOpacity={faded ? 0.14 : selectedCardId && !selected ? 0.45 : 1}
                    transform={`translate(${a.end[0]},${a.end[1]}) rotate(${a.angle}) translate(${-(HOME_R + 1.5) / k},0) scale(${1 / k})`}
                    pointerEvents="none"
                  />
                  {/* Wide invisible hit area so thin arcs are easy to tap */}
                  <path
                    d={a.d}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={16}
                    vectorEffect="non-scaling-stroke"
                    pointerEvents="stroke"
                    className="cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelect({ kind: "card", id: a.card.id });
                    }}
                  >
                    <title>
                      {membersById.get(a.card.sender_id)?.display_name} → {membersById.get(a.card.recipient_id)?.display_name}
                      {transit ? " (in transit)" : ""}
                    </title>
                  </path>
                  {/* A little bird carrying the postcard along its route (not in the replay: it's landed) */}
                  {!reducedMotion && !faded && !progress && (
                    <g pointerEvents="none">
                      <animateMotion
                        dur={`${a.duration}s`}
                        begin={`-${a.delay}s`}
                        repeatCount="indefinite"
                        rotate="auto"
                        path={a.d}
                      />
                      <g transform={`scale(${1.5 / k})`}>
                        <Bird color={a.color} />
                      </g>
                    </g>
                  )}
                </g>
              );
            })}

            {cities.map((c) => {
              const p = project(c.lng, c.lat);
              if (!p) return null;
              const selected = c.key === selectedCity;
              const faded = !!filterId && !!focusCities && !focusCities.has(c.key);
              return (
                <g key={c.key} opacity={faded ? 0.3 : 1}>
                  <StampPin
                    x={p[0]}
                    y={p[1]}
                    k={k}
                    code={c.countryCode}
                    selected={selected}
                    count={c.cards.length}
                    onClick={() => onSelect({ kind: "city", key: c.key })}
                    title={`${c.name}, ${c.country} · ${c.cards.length} ${c.cards.length === 1 ? "card" : "cards"}`}
                  />
                </g>
              );
            })}

            {oldHomes.map((o) => {
              const p = project(o.lng, o.lat);
              if (!p) return null;
              const dim = !!filterId && !involved.has(o.member.id);
              return (
                <g
                  key={o.key}
                  opacity={dim ? 0.35 : 1}
                  className="cursor-pointer"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelect({ kind: "member", id: o.member.id });
                  }}
                >
                  {homeStyle === "house" ? (
                    <g transform={`translate(${p[0]},${p[1]}) scale(${(HOUSE_SCALE * 0.8) / k})`}>
                      <HousePin member={o.member} old />
                    </g>
                  ) : (
                    <circle
                      cx={p[0]}
                      cy={p[1]}
                      r={4 / k}
                      fill="#fffdf7"
                      stroke={o.member.color}
                      strokeWidth={1.6 / k}
                      strokeDasharray={`${2 / k} ${1.5 / k}`}
                    />
                  )}
                  <title>
                    {o.member.display_name} · used to live in {o.city} · {o.cards} {o.cards === 1 ? "card" : "cards"} sent there
                  </title>
                </g>
              );
            })}

            {members.map((m) => {
              const p = project(m.home_lng, m.home_lat);
              if (!p) return null;
              const dim = !!filterId && !involved.has(m.id);
              const selected = m.id === selectedMember;
              const r = (homeStyle === "house" ? HOME_R : selected ? 7 : 5.5) / k;
              return (
                <g
                  key={m.id}
                  opacity={dim ? 0.35 : 1}
                  className="cursor-pointer"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelect({ kind: "member", id: m.id });
                  }}
                >
                  {awaiting?.has(m.id) && (
                    // Something's on its way here: a pulsing ring
                    <circle cx={p[0]} cy={p[1]} r={r} fill="none" stroke={m.color} strokeWidth={2 / k} pointerEvents="none">
                      <animate attributeName="r" values={`${r};${r * 3.2}`} dur="1.8s" repeatCount="indefinite" />
                      <animate attributeName="stroke-opacity" values="0.9;0" dur="1.8s" repeatCount="indefinite" />
                    </circle>
                  )}
                  {homeStyle === "house" ? (
                    <g transform={`translate(${p[0]},${p[1]}) scale(${(HOUSE_SCALE * (selected ? 1.25 : 1)) / k})`}>
                      <HousePin member={m} />
                    </g>
                  ) : (
                    <>
                      <circle cx={p[0]} cy={p[1]} r={r} fill={m.color} stroke="#fff" strokeWidth={2 / k} />
                      <circle cx={p[0]} cy={p[1]} r={r * 0.32} fill="#fff" />
                    </>
                  )}
                  <title>
                    {m.display_name} · home in {m.home_city}
                  </title>
                </g>
              );
            })}

            {/* Names that fit without overlapping (see placedNames) */}
            <g>
              {placedNames.map((n) => (
                <g key={n.key}>{label(n.x, n.y, n.text, { bold: n.bold, dx: n.dx })}</g>
              ))}
            </g>
          </g>
        </svg>
      )}

      {projection && (
        <div className="absolute left-3 top-3 z-[5] flex flex-col overflow-hidden rounded-xl border border-ink/10 bg-white/90 shadow-sm backdrop-blur">
          {[
            { label: "Zoom in", text: "+", fn: () => zoomTo((cur) => scaleAroundCenter(cur, 2, size!), 300) },
            { label: "Zoom out", text: "−", fn: () => zoomTo((cur) => scaleAroundCenter(cur, 1 / 2, size!), 300) },
            { label: "Fit postcards", text: "⤢", fn: () => zoomTo(fitTransform()) },
          ].map((b) => (
            <button
              key={b.label}
              type="button"
              aria-label={b.label}
              title={b.label}
              onClick={b.fn}
              className="flex size-9 items-center justify-center border-b border-ink/10 text-lg last:border-b-0 hover:bg-paper"
            >
              {b.text}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Flag routes: the origin flag's colours laid along the route, start to end,
 * with softened joins. Positioned in map space so it follows the route.
 */
function FlagGradient({
  id,
  colours,
  curve,
}: {
  id: string;
  colours: string[];
  curve: { x1: number; y1: number; x2: number; y2: number };
}) {
  const n = colours.length;
  const soft = n > 1 ? 0.04 : 0;
  return (
    <defs>
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={curve.x1} y1={curve.y1} x2={curve.x2} y2={curve.y2}>
        {colours.flatMap((c, i) => [
          <stop key={`${i}a`} offset={i === 0 ? 0 : i / n + soft} stopColor={c} />,
          <stop key={`${i}b`} offset={i === n - 1 ? 1 : (i + 1) / n - soft} stopColor={c} />,
        ])}
      </linearGradient>
    </defs>
  );
}

/** A thin dark edge under a flag route, so white and pale stripes stay visible. */
function RouteCasing({ d, width, opacity }: { d: string; width: number; opacity: number }) {
  return (
    <path
      d={d}
      fill="none"
      stroke={INK}
      strokeOpacity={0.4 * opacity}
      strokeWidth={width + 1.6}
      strokeLinecap="round"
      vectorEffect="non-scaling-stroke"
      pointerEvents="none"
    />
  );
}

/** House marker (see house.ts), drawn in screen pixels around the origin. */
function HousePin({ member, old = false }: { member: MemberWithAvatar; old?: boolean }) {
  const { cx, cy, r } = HOUSE_WINDOW;
  return (
    <g filter={old ? undefined : "url(#stamp-shadow)"}>
      {old ? (
        <path
          d={HOUSE_PATH}
          fill="#fffdf7"
          fillOpacity={0.92}
          stroke={member.color}
          strokeWidth={1.6}
          strokeDasharray="2.2 1.6"
          strokeLinejoin="round"
        />
      ) : (
        <path d={HOUSE_PATH} fill={member.color} stroke="#fff" strokeWidth={1.8} strokeLinejoin="round" />
      )}
      {!old && member.avatar_url ? (
        <>
          <circle cx={cx} cy={cy} r={r + 0.6} fill="#fff" />
          <image
            href={member.avatar_url}
            x={cx - r}
            y={cy - r}
            width={r * 2}
            height={r * 2}
            preserveAspectRatio="xMidYMid slice"
            clipPath={`url(#home-window-${member.id})`}
          />
        </>
      ) : (
        <text
          x={cx}
          y={cy + 2.4}
          textAnchor="middle"
          fontSize={6.8}
          fontWeight={700}
          fill={old ? member.color : "#fff"}
          className="select-none"
        >
          {initialOf(member)}
        </text>
      )}
    </g>
  );
}

/**
 * A tiny postage stamp: the country's flag on white paper with a perforated
 * edge (a dotted round-capped stroke in the paper colour makes the scallops).
 * Drawn in screen pixels, so it stays the same size at any zoom.
 */
function StampPin({
  x,
  y,
  k,
  code,
  selected,
  count,
  onClick,
  title,
}: {
  x: number;
  y: number;
  k: number;
  code: string;
  selected: boolean;
  count: number;
  onClick: () => void;
  title: string;
}) {
  const w = selected ? 20 : 15;
  const h = w * 0.75;
  const cc = code.toLowerCase();
  return (
    <g
      transform={`translate(${x},${y}) scale(${1 / k})`}
      className="cursor-pointer"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      <title>{title}</title>
      <g filter="url(#stamp-shadow)">
        <rect
          x={-w / 2 - 2}
          y={-h / 2 - 2}
          width={w + 4}
          height={h + 4}
          fill="#fffdf7"
          stroke="#fffdf7"
          strokeWidth="2.4"
          strokeDasharray="0.01 2.7"
          strokeLinecap="round"
        />
      </g>
      <image
        href={`https://flagcdn.com/w40/${cc}.png`}
        x={-w / 2}
        y={-h / 2}
        width={w}
        height={h}
        preserveAspectRatio="none"
      />
      <rect x={-w / 2} y={-h / 2} width={w} height={h} fill="none" stroke="#2a2622" strokeOpacity="0.2" strokeWidth="0.6" />
      {count > 1 && (
        <g transform={`translate(${w / 2 + 1},${-h / 2 - 1})`}>
          <circle r="5.5" fill="#c2503a" stroke="#fff" strokeWidth="1.2" />
          <text y="2.6" textAnchor="middle" fontSize="7" fontWeight="700" fill="#fff">
            {count}
          </text>
        </g>
      )}
    </g>
  );
}

/** The first `t` (0–1) of a quadratic curve, plus the point and heading at its tip. */
function partialCurve(
  c: { x1: number; y1: number; cx: number; cy: number; x2: number; y2: number },
  t: number,
) {
  const s = Math.max(0.001, Math.min(1, t));
  const lerp = (a: number, b: number) => a + (b - a) * s;
  const q0x = lerp(c.x1, c.cx);
  const q0y = lerp(c.y1, c.cy);
  const q1x = lerp(c.cx, c.x2);
  const q1y = lerp(c.cy, c.y2);
  const x = q0x + (q1x - q0x) * s;
  const y = q0y + (q1y - q0y) * s;
  return {
    d: `M${c.x1},${c.y1} Q${q0x},${q0y} ${x},${y}`,
    x,
    y,
    angle: (Math.atan2(q1y - q0y, q1x - q0x) * 180) / Math.PI,
  };
}

/**
 * A swallow seen from above, flying along +x: swept wings with feather tips
 * (flapping), a slim body, forked tail, eyes and a little beak. ~22px wingspan
 * before scaling; white edges keep it readable over any colour.
 */
function Bird({ color }: { color: string }) {
  return (
    <g strokeLinejoin="round">
      <g>
        <animateTransform attributeName="transform" type="scale" values="1 1;1 0.35;1 1" dur="0.42s" repeatCount="indefinite" />
        <path d={BIRD.wing} fill={color} stroke="#fff" strokeWidth="0.8" />
        <path d={BIRD.wing} transform="scale(1,-1)" fill={color} stroke="#fff" strokeWidth="0.8" />
      </g>
      <path d={BIRD.tail} fill={color} stroke="#fff" strokeWidth="0.7" />
      <path d={BIRD.body} fill={color} stroke="#fff" strokeWidth="0.8" />
      <path d={BIRD.beak} fill="#e8a33d" />
      <circle cx="3.3" cy="-0.95" r="0.45" fill="#fff" />
      <circle cx="3.3" cy="0.95" r="0.45" fill="#fff" />
    </g>
  );
}

function scaleAroundCenter(cur: ZoomTransform, factor: number, size: { w: number; h: number }): ZoomTransform {
  const k = Math.min(Math.max(cur.k * factor, 1), 60);
  const cx = size.w / 2;
  const cy = size.h / 2;
  // Keep the point under the centre of the screen fixed.
  const [x, y] = cur.invert([cx, cy]);
  return zoomIdentity.translate(cx - k * x, cy - k * y).scale(k);
}
