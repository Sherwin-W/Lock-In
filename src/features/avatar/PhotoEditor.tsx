"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AppIcon, Overlay } from "@/features/app/ui";
import { drawView, MAX_ZOOM, moveBy, rotate, START, zoomTo, type View } from "./crop";

const PREVIEW_EDGE = 840;
type Point = { x: number; y: number };

/**
 * Move, zoom and turn a photo behind a circle. Touch: drag and pinch. Desktop:
 * drag, scroll wheel, slider. Keyboard: arrows, + and -.
 */
export function PhotoEditor({ source, busy, progress, error, onCancel, onSave }: {
  source: HTMLCanvasElement; busy: boolean; progress: number; error: string | null;
  onCancel: () => void; onSave: (view: View) => void;
}) {
  const [view, setView] = useState<View>(START);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const fingers = useRef(new Map<number, Point>());

  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (ctx) drawView(ctx, source, view, PREVIEW_EDGE);
  }, [source, view]);

  useEffect(() => { stage.current?.focus(); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) onCancel(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onCancel]);

  // React's wheel handler is passive, so it couldn't stop the page zooming.
  useEffect(() => {
    const el = stage.current;
    if (!el || busy) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = at(el, e);
      setView((v) => zoomTo(v, v.zoom * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), source, p.x, p.y));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [source, busy]);

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const held = fingers.current;
    if (busy || !held.has(e.pointerId)) return;
    const before = pinch([...held.values()]);
    held.set(e.pointerId, at(e.currentTarget, e));
    const after = pinch([...held.values()]);
    setView((v) => {
      const moved = moveBy(v, after.x - before.x, after.y - before.y, source);
      return before.spread && after.spread ? zoomTo(moved, moved.zoom * (after.spread / before.spread), source, after.x, after.y) : moved;
    });
  }
  const release = (e: React.PointerEvent) => { fingers.current.delete(e.pointerId); };

  function onKeyDown(e: React.KeyboardEvent) {
    const step = { ArrowLeft: [-0.03, 0], ArrowRight: [0.03, 0], ArrowUp: [0, -0.03], ArrowDown: [0, 0.03] }[e.key];
    if (busy || (!step && !"+=-".includes(e.key))) return;
    e.preventDefault();
    setView((v) => step ? moveBy(v, step[0], step[1], source) : zoomTo(v, v.zoom * (e.key === "-" ? 1 / 1.1 : 1.1), source));
  }

  const percent = Math.round(progress * 100);
  return <Overlay><div className="photo-editor" role="dialog" aria-modal="true" aria-labelledby="photo-editor-title">
    <header><h2 id="photo-editor-title">Move and zoom</h2><p>Friends see what&apos;s inside the circle.</p></header>
    <div ref={stage} className="photo-stage" tabIndex={0} role="group" aria-label="Photo position. Arrow keys move it, plus and minus zoom."
      aria-disabled={busy} onKeyDown={onKeyDown} onPointerMove={onPointerMove} onPointerUp={release} onPointerCancel={release}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); fingers.current.set(e.pointerId, at(e.currentTarget, e)); }}>
      <canvas ref={canvas} width={PREVIEW_EDGE} height={PREVIEW_EDGE} />
      <span className="photo-ring" aria-hidden />
    </div>
    <div className="photo-tools">
      <label className="photo-zoom"><span>Zoom</span>
        <input type="range" min={1} max={MAX_ZOOM} step={0.01} value={view.zoom} disabled={busy}
          onChange={(e) => { const zoom = Number(e.target.value); setView((v) => zoomTo(v, zoom, source)); }} /></label>
      <button type="button" className="icon-btn light" disabled={busy} onClick={() => setView((v) => rotate(v, source))} aria-label="Rotate 90 degrees"><AppIcon name="rotate" /></button>
    </div>
    <div className="photo-status">
      {busy && <>
        <p role="status">{percent < 100 ? "Uploading your picture…" : "Almost there…"}</p>
        <div className="progress" role="progressbar" aria-label="Upload" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><span style={{ width: `${percent}%` }} /></div>
      </>}
      {!busy && error && <p role="alert" className="photo-error">{error}</p>}
    </div>
    <footer>
      <button type="button" className="btn-ghost" disabled={busy} onClick={onCancel}>Cancel</button>
      <button type="button" className="btn-solid" disabled={busy} onClick={() => onSave(view)}>{busy ? "Saving…" : error ? "Try again" : "Save"}</button>
    </footer>
  </div></Overlay>;
}

/** Pointer position from the stage's centre, in stage widths. */
function at(el: HTMLElement, e: { clientX: number; clientY: number }): Point {
  const box = el.getBoundingClientRect();
  return { x: (e.clientX - box.left) / box.width - 0.5, y: (e.clientY - box.top) / box.height - 0.5 };
}

/** Middle of the fingers, and how far apart the first two are. */
function pinch(points: Point[]) {
  const [a, b = a] = points;
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, spread: Math.hypot(a.x - b.x, a.y - b.y) };
}
