"use client";

import { useEffect, useRef } from "react";
import { ACTIVATE_PX, dismisses, SETTLE_MS, sheetOffset, Speed } from "./gesture";

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Things inside a sheet that use a downward drag themselves. */
const OWN_DRAG = "input, textarea, select, video, [role=slider], .no-sheet-drag";

/**
 * Drag a sheet down to close it. The handle and title always work (finger, pen
 * or mouse); the content works with a finger once it is scrolled to the top.
 * Moves the elements directly, so nothing re-renders while a finger is down.
 */
export function useSheetDrag({ open, panel, handle, body, onDismiss }: {
  open: boolean;
  panel: React.RefObject<HTMLElement | null>; handle: React.RefObject<HTMLElement | null>; body: React.RefObject<HTMLElement | null>;
  /** The sheet has slid off the screen. */
  onDismiss: () => void;
}) {
  const latest = useRef(onDismiss);
  useEffect(() => { latest.current = onDismiss; }, [onDismiss]);

  useEffect(() => {
    const sheet = panel.current, grip = handle.current, content = body.current;
    if (!open || !sheet || !grip || !content) return;
    const backdrop = sheet.parentElement!;
    let speed = new Speed();
    let startY = 0, startX = 0, offset = 0;
    let state: "idle" | "waiting" | "dragging" | "gone" = "idle";
    let settle: ReturnType<typeof setTimeout> | undefined;

    const place = (y: number) => {
      offset = y;
      sheet.style.transform = y ? `translate3d(0, ${y}px, 0)` : "";
      backdrop.style.setProperty("--sheet-shade", String(Math.max(0, 1 - Math.max(0, y) / sheet.offsetHeight)));
    };
    const animate = (on: boolean) => { sheet.classList.toggle("settling", on); backdrop.classList.toggle("settling", on); };
    const press = (x: number, y: number, t: number) => {
      if (state === "gone") return;
      clearTimeout(settle); // caught on its way back
      animate(false);
      startX = x; startY = y - offset; speed = new Speed(); speed.add(y, t);
      state = "waiting";
    };
    const travel = (y: number, t: number) => { speed.add(y, t); place(sheetOffset(y - startY)); };
    const start = (y: number) => {
      state = "dragging";
      startY = y - offset; // no jump by the distance it took to notice
      sheet.classList.add("dragging");
    };
    const back = () => {
      if (reduced()) { place(0); return; }
      animate(true); place(0);
      settle = setTimeout(() => animate(false), SETTLE_MS);
    };
    const release = (t: number, cancelled: boolean) => {
      const was = state;
      if (was === "gone") return;
      state = "idle";
      sheet.classList.remove("dragging");
      if (was !== "dragging") { if (offset) back(); return; }
      if (cancelled || !dismisses(offset, sheet.offsetHeight, speed.at(t))) { back(); return; }
      state = "gone";
      // Some sheets refuse to close while they save something: those come back.
      const leave = () => { latest.current(); settle = setTimeout(() => { state = "idle"; back(); }, 80); };
      if (reduced()) { leave(); return; }
      animate(true); place(sheet.offsetHeight);
      settle = setTimeout(leave, SETTLE_MS - 40);
    };

    // The handle: pointer events, so a mouse and a pen work too.
    let pointer: number | null = null;
    const down = (e: PointerEvent) => {
      if (pointer !== null || (e.pointerType === "mouse" && e.button !== 0) || (e.target as Element).closest("button, a")) return;
      pointer = e.pointerId;
      press(e.clientX, e.clientY, e.timeStamp);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      if (state === "waiting") {
        if (Math.abs(e.clientY - startY - offset) < ACTIVATE_PX) return;
        grip.setPointerCapture(e.pointerId);
        start(e.clientY);
      }
      if (state === "dragging") travel(e.clientY, e.timeStamp);
    };
    const up = (e: PointerEvent) => { if (e.pointerId === pointer) { pointer = null; release(e.timeStamp, e.type === "pointercancel"); } };

    // The content: touch events, because only they can turn a scroll into a drag.
    let finger: number | null = null;
    const touch = (e: TouchEvent) => [...e.changedTouches].find((t) => t.identifier === finger);
    const touchDown = (e: TouchEvent) => {
      if (finger !== null || e.touches.length !== 1 || content.scrollTop > 0 || (e.target as Element).closest(OWN_DRAG)) return;
      const t = e.touches[0];
      finger = t.identifier;
      press(t.clientX, t.clientY, e.timeStamp);
    };
    const touchMove = (e: TouchEvent) => {
      const t = touch(e);
      if (!t) return;
      if (state === "waiting") {
        const dy = t.clientY - startY - offset, dx = t.clientX - startX;
        if (e.touches.length > 1 || dy < 0 || content.scrollTop > 0 || Math.abs(dx) > Math.max(ACTIVATE_PX, dy)) {
          if (Math.abs(dy) < 3 && Math.abs(dx) < 3) return;
          finger = null; release(e.timeStamp, true); return; // a scroll or a sideways swipe: not ours
        }
        if (dy < ACTIVATE_PX) { if (e.cancelable && dy > 2) e.preventDefault(); return; }
        start(t.clientY);
      }
      if (state === "dragging") { if (e.cancelable) e.preventDefault(); travel(t.clientY, e.timeStamp); }
    };
    const touchUp = (e: TouchEvent) => { if (touch(e)) { finger = null; release(e.timeStamp, e.type === "touchcancel"); } };
    // A drag must not also press the button it started on.
    let dragged = false;
    const noteDrag = () => { dragged = state === "dragging" || state === "gone"; };
    const click = (e: MouseEvent) => { if (dragged) { dragged = false; e.preventDefault(); e.stopPropagation(); } };

    grip.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    content.addEventListener("touchstart", touchDown, { passive: true });
    content.addEventListener("touchmove", touchMove, { passive: false });
    content.addEventListener("touchend", noteDrag, true);
    content.addEventListener("touchend", touchUp);
    content.addEventListener("touchcancel", touchUp);
    content.addEventListener("click", click, true);
    return () => {
      clearTimeout(settle);
      grip.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      content.removeEventListener("touchstart", touchDown);
      content.removeEventListener("touchmove", touchMove);
      content.removeEventListener("touchend", noteDrag, true);
      content.removeEventListener("touchend", touchUp);
      content.removeEventListener("touchcancel", touchUp);
      content.removeEventListener("click", click, true);
    };
  }, [open, panel, handle, body]);
}
