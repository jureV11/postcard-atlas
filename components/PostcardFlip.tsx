"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Postmark } from "@/components/Postmark";
import styles from "./PostcardFlip.module.css";

type PostmarkInfo = { city: string; country: string; date: string };

/**
 * The postcard as an object. Tap it to see it up close (full screen, tap to zoom, like
 * meetup photos); "Turn over" flips it to read the back (#84).
 */
export function PostcardFlip({
  frontUrl,
  backUrl,
  alt,
  size = "lg",
  postmark,
}: {
  frontUrl: string | null;
  backUrl: string | null;
  alt: string;
  size?: "sm" | "lg";
  postmark?: PostmarkInfo;
}) {
  const [flipped, setFlipped] = useState(false);
  const [viewing, setViewing] = useState(false);
  const canFlip = !!frontUrl && !!backUrl;
  const only = frontUrl ?? backUrl;

  if (!only) return null;
  const sides = canFlip
    ? [
        { url: frontUrl!, label: "Front" },
        { url: backUrl!, label: "Back" },
      ]
    : [{ url: only, label: frontUrl ? "Front" : "Back" }];

  return (
    <div className="space-y-2">
      <div
        role="button"
        tabIndex={0}
        onClick={() => setViewing(true)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setViewing(true);
          }
        }}
        aria-label={`See the ${flipped ? "back" : sides[0].label.toLowerCase()} up close`}
        className="card-bump block w-full cursor-zoom-in select-none rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink/40"
      >
        {canFlip ? (
          <div className={`${styles.card} relative aspect-[3/2] w-full`} data-flipped={flipped}>
            <Face url={frontUrl} alt={`${alt} — front`} label="Front" size={size} postmark={postmark} hidden={flipped} />
            <Face url={backUrl} alt={`${alt} — back`} label="Back" size={size} back hidden={!flipped} />
          </div>
        ) : (
          <Face url={only} alt={`${alt} — ${sides[0].label.toLowerCase()}`} label={sides[0].label} size={size} postmark={postmark} static />
        )}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
        {canFlip && (
          <button
            type="button"
            onClick={() => setFlipped((f) => !f)}
            aria-pressed={flipped}
            className="min-h-9 text-sm font-medium text-stamp hover:underline"
          >
            <span aria-hidden="true">↻</span> {flipped ? "Turn to the front" : "Turn over"}
          </button>
        )}
        <p className="text-xs text-ink-soft">Tap the card to see it up close</p>
      </div>
      {viewing && (
        <PostcardViewer
          alt={alt}
          sides={sides}
          side={canFlip && flipped ? 1 : 0}
          onTurn={() => setFlipped((f) => !f)}
          onClose={() => setViewing(false)}
        />
      )}
    </div>
  );
}

const ZOOM = 2.5;

/**
 * Full screen, one side at a time, like the meetup photo viewer: tap the card to zoom in
 * there, move the mouse (or drag) to look around, tap again to zoom out. "Turn over" shows
 * the other side; Esc, ✕ or a tap beside the card closes it.
 */
function PostcardViewer({
  alt,
  sides,
  side,
  onTurn,
  onClose,
}: {
  alt: string;
  sides: { url: string; label: string }[];
  side: number;
  onTurn: () => void;
  onClose: () => void;
}) {
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null); // the zoomed-in point, 0–1 across and down
  const img = useRef<HTMLImageElement>(null);
  const base = useRef<DOMRect | null>(null); // the card's size before zooming
  const down = useRef<{ x: number; y: number; zoom: { x: number; y: number } | null } | null>(null);
  const shown = sides[side];
  const clamp = (n: number) => Math.min(1, Math.max(0, n));
  const turn = () => {
    setZoom(null);
    onTurn();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") (zoom ? setZoom(null) : onClose());
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden"; // the page behind stays put
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  });

  function onPointerMove(e: React.PointerEvent) {
    const b = base.current;
    if (!zoom || !b) return;
    const start = down.current;
    if (start?.zoom) {
      // Dragging: the card follows the finger
      const k = ZOOM - 1;
      setZoom({ x: clamp(start.zoom.x - (e.clientX - start.x) / (b.width * k)), y: clamp(start.zoom.y - (e.clientY - start.y) / (b.height * k)) });
    } else if (e.pointerType === "mouse") {
      // A mouse just looks around wherever it points
      setZoom({ x: clamp((e.clientX - b.left) / b.width), y: clamp((e.clientY - b.top) / b.height) });
    }
  }

  function onPointerUp(e: React.PointerEvent) {
    const start = down.current;
    down.current = null;
    if (!start || (e.target as Element).closest("button")) return;
    const moved = Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10;
    if (zoom) {
      if (!moved) setZoom(null); // a tap zooms back out
    } else if (moved) {
      return;
    } else if (e.target === img.current && img.current) {
      const r = img.current.getBoundingClientRect();
      base.current = r;
      setZoom({ x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) });
    } else onClose(); // a tap beside the card
  }

  // On <body>, so a card inside a moving or scrolling panel still covers the whole screen
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${alt}, ${shown.label.toLowerCase()}`}
      className={`fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-[#1a1714]/95 p-4 sm:p-14 ${zoom ? "touch-none" : ""}`}
      onPointerDown={(e) => (down.current = { x: e.clientX, y: e.clientY, zoom })}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => (down.current = null)}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={img}
        key={shown.url}
        src={shown.url}
        alt={`${alt} — ${shown.label.toLowerCase()}`}
        className={`max-h-full max-w-full rounded-[3px] object-contain shadow-2xl select-none ${
          zoom ? "cursor-zoom-out" : "cursor-zoom-in transition-transform duration-200"
        }`}
        style={zoom ? { transform: `scale(${ZOOM})`, transformOrigin: `${zoom.x * 100}% ${zoom.y * 100}%` } : undefined}
        draggable={false}
      />
      <p className="absolute top-4 left-1/2 -translate-x-1/2 text-sm font-medium text-paper/80">{shown.label}</p>
      <button
        type="button"
        aria-label="Close"
        className="absolute top-3 right-3 flex size-11 items-center justify-center rounded-full bg-paper/15 text-xl text-paper hover:bg-paper/30"
        onClick={onClose}
      >
        ✕
      </button>
      {sides.length > 1 && !zoom && (
        <button
          type="button"
          className="absolute bottom-4 left-1/2 flex min-h-11 -translate-x-1/2 items-center gap-2 rounded-full bg-paper/15 px-5 text-paper hover:bg-paper/30"
          onClick={turn}
        >
          <span aria-hidden="true">↻</span> Turn over
        </button>
      )}
    </div>,
    document.body,
  );
}

function Face({
  url,
  alt,
  label,
  size,
  back,
  hidden,
  postmark,
  static: isStatic,
}: {
  url: string;
  alt: string;
  label: string;
  size: "sm" | "lg";
  back?: boolean;
  hidden?: boolean;
  postmark?: PostmarkInfo;
  static?: boolean;
}) {
  return (
    <div
      aria-hidden={hidden}
      className={`${isStatic ? "relative aspect-[3/2]" : `absolute inset-0 ${back ? styles.back : styles.front}`} overflow-hidden ${
        size === "lg" ? "rounded-xl" : "rounded-lg"
      } border border-ink/10 bg-paper-deep shadow-[0_2px_6px_rgb(42_38_34/0.08),0_12px_32px_-12px_rgb(42_38_34/0.35)]`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={alt} className="size-full object-contain" draggable={false} />
      <span className="absolute left-2 top-2 rounded-full bg-ink/65 px-2 py-0.5 text-[11px] font-medium text-paper">
        {label}
      </span>
      {postmark && (
        <Postmark
          {...postmark}
          className={`postmark pointer-events-none absolute ${
            size === "lg" ? "-right-2 top-3 w-[42%] max-w-[260px]" : "-right-1 top-2 w-[48%]"
          }`}
        />
      )}
    </div>
  );
}
