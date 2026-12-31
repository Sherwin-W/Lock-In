"use client";

import { useEffect, useRef, useState } from "react";

const TRIGGER = 70;

/**
 * Pull down from the top of the page (touch only) to refresh. Returns how far
 * the finger has pulled (0–1+) and whether a refresh is running, for the indicator.
 */
export function usePullToRefresh(onRefresh: () => Promise<void>) {
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const start = useRef<number | null>(null);
  const distance = useRef(0);
  const running = useRef(false);
  const latest = useRef(onRefresh);
  useEffect(() => { latest.current = onRefresh; }, [onRefresh]);

  useEffect(() => {
    const blocked = (t: EventTarget | null) =>
      t instanceof Element && !!t.closest(".sheet-backdrop, .chat-screen, .garden, .viewer, .photo-editor, input, textarea, select, .story-row, .no-pull");
    const down = (e: TouchEvent) => {
      if (running.current || window.scrollY > 0 || e.touches.length !== 1 || blocked(e.target)) { start.current = null; return; }
      start.current = e.touches[0].clientY; distance.current = 0;
    };
    const move = (e: TouchEvent) => {
      if (start.current === null) return;
      const d = e.touches[0].clientY - start.current;
      if (d <= 0 || window.scrollY > 0) { distance.current = 0; setPull(0); return; }
      distance.current = d;
      setPull(Math.min(1.4, d / TRIGGER / 1.6));
    };
    const up = async () => {
      if (start.current === null) return;
      start.current = null;
      const go = distance.current / 1.6 >= TRIGGER;
      setPull(0); distance.current = 0;
      if (!go) return;
      running.current = true; setRefreshing(true);
      try { await latest.current(); } catch { /* offline: keep what we have */ }
      finally { running.current = false; setRefreshing(false); }
    };
    window.addEventListener("touchstart", down, { passive: true });
    window.addEventListener("touchmove", move, { passive: true });
    window.addEventListener("touchend", up);
    window.addEventListener("touchcancel", up);
    return () => {
      window.removeEventListener("touchstart", down);
      window.removeEventListener("touchmove", move);
      window.removeEventListener("touchend", up);
      window.removeEventListener("touchcancel", up);
    };
  }, []);
  return { pull, refreshing };
}
