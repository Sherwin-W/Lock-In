"use client";

import { useEffect, useRef } from "react";
import { ACTIVATE_PX, clampZoom, DOUBLE_TAP_ZOOM, MAX_ZOOM, resist, SETTLE_MS, Speed, swipeStep, zoomAt, dismisses, type Zoom } from "@/features/app/gesture";

const REST: Zoom = { scale: 1, x: 0, y: 0 };
const DOUBLE_TAP_MS = 280;

/**
 * One photo or video on a full screen, with the gestures people expect:
 * pinch, double-tap and drag to look closer; sideways to the next one; down to
 * close. One finger does one thing at a time: the first direction decides, and
 * a zoomed photo only moves around. Styles are set directly while fingers are
 * down, so nothing re-renders mid-gesture.
 */
export function ZoomSurface({ children, zoomable = true, onDismiss, onStep, canStep, onTap, onZoom, shade }: {
  children: React.ReactNode; zoomable?: boolean;
  onDismiss: () => void;
  /** Swiped to the next (1) or previous (-1) one. */
  onStep?: (step: 1 | -1) => void; canStep?: (step: 1 | -1) => boolean;
  /** A single tap; `onMedia` is false on the empty space around it. */
  onTap?: (onMedia: boolean) => void;
  onZoom?: (zoomed: boolean) => void;
  /** Element whose --shade follows how far it was pulled down (1 = not at all). */
  shade?: React.RefObject<HTMLElement | null>;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const latest = useRef({ zoomable, onDismiss, onStep, canStep, onTap, onZoom });
  useEffect(() => { latest.current = { zoomable, onDismiss, onStep, canStep, onTap, onZoom }; });

  useEffect(() => {
    const area = stage.current!, media = holder.current!;
    const fingers = new Map<number, { x: number; y: number }>();
    let zoom = REST, before = REST;
    let mode: "none" | "waiting" | "pan" | "side" | "down" | "pinch" = "none";
    let from = { x: 0, y: 0 }, gap = 0, mid = { x: 0, y: 0 };
    let speedX = new Speed(), speedY = new Speed();
    let lastTap = { at: 0, x: 0, y: 0 };
    let tapTimer: ReturnType<typeof setTimeout> | undefined, settleTimer: ReturnType<typeof setTimeout> | undefined;

    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const setShade = (v: number) => shade?.current?.style.setProperty("--shade", String(v));
    const show = (x: number, y: number, scale: number) => { media.style.transform = x || y || scale !== 1 ? `translate3d(${x}px, ${y}px, 0) scale(${scale})` : ""; };
    const smooth = (on: boolean) => {
      clearTimeout(settleTimer);
      media.style.transition = on && !still ? `transform ${SETTLE_MS}ms cubic-bezier(.22,.8,.3,1)` : "";
      if (on) settleTimer = setTimeout(() => { media.style.transition = ""; }, SETTLE_MS);
    };
    const boxes = () => {
      const inner = (media.firstElementChild ?? media) as HTMLElement;
      return [{ width: inner.offsetWidth, height: inner.offsetHeight }, { width: area.clientWidth, height: area.clientHeight }] as const;
    };
    const setZoom = (next: Zoom, clamp = true) => {
      const was = zoom.scale > 1.01;
      zoom = clamp ? clampZoom(next, ...boxes()) : next;
      show(zoom.x, zoom.y, zoom.scale);
      if (was !== zoom.scale > 1.01) { area.dataset.zoomed = String(!was); latest.current.onZoom?.(!was); }
    };
    /** Relative to the middle of the stage. */
    const local = (x: number, y: number) => { const r = area.getBoundingClientRect(); return { x: x - r.left - r.width / 2, y: y - r.top - r.height / 2 }; };
    const toggleZoom = (x: number, y: number) => {
      const p = local(x, y);
      smooth(true);
      setZoom(zoom.scale > 1.01 ? REST : zoomAt(zoom, DOUBLE_TAP_ZOOM, p.x, p.y));
    };
    const home = () => { smooth(true); setZoom(zoom.scale > 1.01 ? zoom : REST); setShade(1); };
    const startPinch = () => {
      const [a, b] = [...fingers.values()];
      gap = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      mid = local((a.x + b.x) / 2, (a.y + b.y) / 2);
      before = zoom; mode = "pinch";
      setShade(1);
    };

    const down = (e: PointerEvent) => {
      if ((e.pointerType === "mouse" && e.button !== 0) || (e.target as Element).closest("button, input, a, .viewer-controls")) return;
      if (fingers.size >= 2) return;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { area.setPointerCapture(e.pointerId); } catch { /* already gone */ }
      smooth(false);
      if (fingers.size === 2) { clearTimeout(tapTimer); if (latest.current.zoomable) startPinch(); else { mode = "none"; home(); } return; }
      from = { x: e.clientX, y: e.clientY }; before = zoom; mode = "waiting";
      speedX = new Speed(); speedY = new Speed();
      speedX.add(e.clientX, e.timeStamp); speedY.add(e.clientY, e.timeStamp);
    };
    const move = (e: PointerEvent) => {
      if (!fingers.has(e.pointerId)) return;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (mode === "pinch") {
        const [a, b] = [...fingers.values()];
        if (!b) return;
        const now = local((a.x + b.x) / 2, (a.y + b.y) / 2);
        const z = zoomAt(before, before.scale * (Math.hypot(a.x - b.x, a.y - b.y) / gap), mid.x, mid.y);
        setZoom({ scale: z.scale, x: z.x + now.x - mid.x, y: z.y + now.y - mid.y });
        return;
      }
      const dx = e.clientX - from.x, dy = e.clientY - from.y;
      speedX.add(e.clientX, e.timeStamp); speedY.add(e.clientY, e.timeStamp);
      if (mode === "waiting") {
        if (Math.hypot(dx, dy) < ACTIVATE_PX) return;
        mode = zoom.scale > 1.01 ? "pan" : Math.abs(dx) > Math.abs(dy) ? "side" : "down";
      }
      if (mode === "pan") setZoom({ ...before, x: before.x + dx, y: before.y + dy });
      if (mode === "side") show(latest.current.canStep?.(dx < 0 ? 1 : -1) ? dx : resist(dx), 0, 1);
      if (mode === "down") {
        const pulled = dy > 0 ? dy : resist(dy, 20), share = Math.max(0, pulled) / area.clientHeight;
        show(dx * 0.4, pulled, 1 - share * 0.35);
        setShade(Math.max(0, 1 - share * 1.6));
      }
    };
    const up = (e: PointerEvent) => {
      if (!fingers.delete(e.pointerId)) return;
      const was = mode, cancelled = e.type === "pointercancel";
      if (was === "pinch") {
        // One finger is still down: carry on moving the photo with it.
        const rest = [...fingers.values()][0];
        if (rest) { from = rest; before = zoom; mode = zoom.scale > 1.01 ? "pan" : "none"; } else { mode = "none"; home(); }
        return;
      }
      if (fingers.size) return;
      mode = "none";
      const dx = e.clientX - from.x, dy = e.clientY - from.y;
      if (cancelled) return home();
      if (was === "side") {
        const step = swipeStep(dx, area.clientWidth, speedX.at(e.timeStamp));
        if (step && latest.current.canStep?.(step)) { smooth(false); setZoom(REST); latest.current.onStep?.(step); } else home();
      } else if (was === "down") {
        if (dismisses(dy, area.clientHeight * 0.6, speedY.at(e.timeStamp))) latest.current.onDismiss(); else home();
      } else if (was === "waiting") {
        const inner = (media.firstElementChild ?? media).getBoundingClientRect();
        const onMedia = e.clientX >= inner.left && e.clientX <= inner.right && e.clientY >= inner.top && e.clientY <= inner.bottom;
        const again = e.timeStamp - lastTap.at < DOUBLE_TAP_MS && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 40;
        clearTimeout(tapTimer);
        if (again && onMedia && latest.current.zoomable) { lastTap = { at: 0, x: 0, y: 0 }; toggleZoom(e.clientX, e.clientY); return; }
        lastTap = { at: e.timeStamp, x: e.clientX, y: e.clientY };
        const tap = () => latest.current.onTap?.(onMedia);
        if (onMedia && latest.current.zoomable) tapTimer = setTimeout(tap, DOUBLE_TAP_MS); else tap();
      }
    };
    // Trackpad pinch and ctrl+wheel on computers.
    const wheel = (e: WheelEvent) => {
      if (!latest.current.zoomable || (!e.ctrlKey && zoom.scale <= 1.01)) return;
      e.preventDefault();
      if (e.ctrlKey) { const p = local(e.clientX, e.clientY); setZoom(zoomAt(zoom, zoom.scale * Math.exp(-e.deltaY / 120), p.x, p.y)); }
      else setZoom({ ...zoom, x: zoom.x - e.deltaX, y: zoom.y - e.deltaY });
    };
    const key = (e: KeyboardEvent) => {
      if (!latest.current.zoomable || (e.target as Element).closest?.("input")) return;
      if (e.key === "+" || e.key === "=") { smooth(true); setZoom(zoomAt(zoom, Math.min(MAX_ZOOM, zoom.scale * 1.5), 0, 0)); }
      if (e.key === "-") { smooth(true); setZoom(zoomAt(zoom, zoom.scale / 1.5, 0, 0)); }
    };
    // iPhone Safari would zoom the whole page on a pinch.
    const gesture = (e: Event) => e.preventDefault();

    area.addEventListener("pointerdown", down);
    area.addEventListener("pointermove", move);
    area.addEventListener("pointerup", up);
    area.addEventListener("pointercancel", up);
    area.addEventListener("wheel", wheel, { passive: false });
    area.addEventListener("gesturestart", gesture);
    window.addEventListener("keydown", key);
    return () => {
      clearTimeout(tapTimer); clearTimeout(settleTimer);
      area.removeEventListener("pointerdown", down);
      area.removeEventListener("pointermove", move);
      area.removeEventListener("pointerup", up);
      area.removeEventListener("pointercancel", up);
      area.removeEventListener("wheel", wheel);
      area.removeEventListener("gesturestart", gesture);
      window.removeEventListener("keydown", key);
    };
  }, [shade]);

  return <div ref={stage} className="zoom-stage"><div ref={holder} className="zoom-holder">{children}</div></div>;
}
