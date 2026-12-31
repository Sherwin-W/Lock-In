"use client";

import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useSheetDrag } from "./useSheetDrag";

/** Overlays render at <body> so transformed/animated parents can't clip them. */
export function Overlay({ children }: { children: React.ReactNode }) {
  return createPortal(children, document.body);
}

/* Icons ------------------------------------------------------------------ */
const PATHS = {
  tasks: "M9 11l3 3 8-8M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9",
  friends: "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z",
  league: "M12 3 4 6v6c0 4.4 3.4 8 8 9 4.6-1 8-4.6 8-9V6l-8-3Z",
  wins: "M4 5h16v14H4zM4 15l4-4 4 4 3-3 5 5M15 9h.01",
  stats: "M12 2 21 7v10l-9 5-9-5V7l9-5Z",
  gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.3l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-2.2-1.3L14.4 3h-4l-.4 2.4a7.6 7.6 0 0 0-2.2 1.3l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.6l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 2.2 1.3l.4 2.4h4l.4-2.4a7.6 7.6 0 0 0 2.2-1.3l2.4 1 2-3.4-2-1.6c.1-.4.1-.9.1-1.3Z",
  plus: "M12 5v14M5 12h14",
  send: "M4 12 20 4l-6 16-3-7-7-1Z",
  close: "M6 6l12 12M18 6 6 18",
  back: "M15 5l-7 7 7 7",
  chevron: "M9 5l7 7-7 7",
  camera: "M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z",
  crown: "M3 8l4 4 5-7 5 7 4-4-2 11H5L3 8Z",
  flame: "M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 3 3 5 1-1 1-5 1-9Z",
  users: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9v-1a6 6 0 0 1 12 0v1m2-17a4 4 0 0 1 0 8m3 9v-1a6 6 0 0 0-3-5",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm5-2 4 4",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  hand: "M8 13V5.5a1.5 1.5 0 0 1 3 0V11m0-1V4.5a1.5 1.5 0 0 1 3 0V11m0-4.5a1.5 1.5 0 0 1 3 0V13m-9 0-1.5-2a1.6 1.6 0 0 0-2.6 1.9L8 19c1 1.3 2.5 2 4 2h1a6 6 0 0 0 6-6v-3a1.5 1.5 0 0 0-3 0",
  swap: "M7 7h13l-4-4M17 17H4l4 4",
  sparkle: "m12 3 2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2Z",
  lock: "M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4",
  check: "m5 12 4 4L19 6",
  info: "M12 8h.01M11 12h1v5h1M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z",
  profile: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9a7 7 0 0 1 14 0",
  thumbUp: "M7 10v10H4V10h3Zm0 0 4-7c1.5 0 2.5 1 2.2 2.6L12.6 9H19a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.8 20H7",
  thumbDown: "M17 14V4h3v10h-3Zm0 0-4 7c-1.5 0-2.5-1-2.2-2.6l.6-3.4H5a2 2 0 0 1-2-2.3l1.2-7A2 2 0 0 1 6.2 4H17",
  rotate: "M20 5v5h-5M19.4 10A8 8 0 1 0 20 14",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  bell: "M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2Zm4 4a2 2 0 0 0 4 0",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  edit: "M4 20h4L19 9l-4-4L4 16v4ZM13 7l4 4",
  leave: "M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10",
  moon: "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z",
  share: "M12 3v12M7 8l5-5 5 5M5 13v7h14v-7",
  userMinus: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9v-1a6 6 0 0 1 12 0v1M16 11h6",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  flag: "M5 21V4h11l-1.5 4L16 12H5",
  chat: "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12ZM9 12h.01M13 12h.01M17 12h.01",
  video: "M3 7h12v10H3zM15 11l6-3.5v9L15 13",
  play: "M8 5l11 7-11 7V5Z",
  pause: "M7 5h3v14H7zM14 5h3v14h-3z",
  sound: "M4 9v6h4l5 4V5L8 9H4ZM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11",
  mute: "M4 9v6h4l5 4V5L8 9H4ZM17 9.5l5 5M22 9.5l-5 5",
  down: "M12 5v14M6 13l6 6 6-6",
  block: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM5.6 5.6l12.8 12.8",
} as const;
export type IconName = keyof typeof PATHS;

export function AppIcon({ name, size = 22, filled = false }: { name: IconName; size?: number; filled?: boolean }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill={filled ? "currentColor" : "none"}
    stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={PATHS[name]} /></svg>;
}

/** Matches .sheet-backdrop.leaving in app.css. */
const SHEET_OUT_MS = 170;

/* Bottom sheet: closes with X, Escape, a tap outside, or a drag down (see useSheetDrag). */
export function Sheet({ open, onClose, title, children, tall = false }: {
  open: boolean; onClose: () => void; title: string; children: React.ReactNode; tall?: boolean;
}) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const handle = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [leaving, setLeaving] = useState(false);
  const latest = useRef(onClose);
  useEffect(() => { latest.current = onClose; }, [onClose]);
  // Slides away first, then closes for real.
  const close = useCallback(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) latest.current(); else setLeaving(true);
  }, []);
  useEffect(() => {
    if (!leaving) return;
    const finish = () => { setLeaving(false); latest.current(); };
    const t = setTimeout(finish, SHEET_OUT_MS);
    // A tap on the page while it slides away: close now, so what the tap opens isn't closed again.
    window.addEventListener("pointerdown", finish, { capture: true, once: true });
    return () => { clearTimeout(t); window.removeEventListener("pointerdown", finish, true); };
  }, [leaving]);
  // Focus once when it opens. The parent re-renders on every background refresh,
  // which must not pull focus out of a field someone is typing in.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", onKey);
    panel.current?.focus();
    return () => { window.removeEventListener("keydown", onKey); setLeaving(false); };
  }, [open, close]);
  // Dragged off the screen already, so there is nothing left to animate.
  useSheetDrag({ open, panel, handle, body, onDismiss: useCallback(() => latest.current(), []) });
  if (!open) return null;
  return <Overlay><div className={`sheet-backdrop ${leaving ? "leaving" : ""}`} inert={leaving} aria-hidden={leaving || undefined} onClick={close}>
    <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={id}
      className={`sheet ${tall ? "sheet-tall" : ""}`} onClick={(e) => e.stopPropagation()}>
      <div ref={handle} className="sheet-handle">
        <div className="sheet-grip" aria-hidden />
        <div className="sheet-head"><h2 id={id}>{title}</h2>
          <button type="button" className="icon-btn" onClick={close} aria-label="Close"><AppIcon name="close" size={18} /></button></div>
      </div>
      <div ref={body} className="sheet-body">{children}</div>
    </div>
  </div></Overlay>;
}

/** Adds "in" to an element once it has been on screen, so its bars grow where people can see them. */
export function useGrowIn<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const watch = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { setSeen(true); watch.disconnect(); } }, { rootMargin: "0px 0px -90px" });
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);
  return { ref, grow: seen ? "grow in" : "grow" };
}

/** Red unread count for the corner of a button that already says the number aloud. */
export function UnreadBadge({ count }: { count: number }) {
  return count > 0 ? <span className="unread-badge" aria-hidden>{count > 99 ? "99+" : count}</span> : null;
}

/* Segmented sub-tabs ------------------------------------------------------- */
export function Segmented<T extends string>({ value, options, onChange, label }: {
  value: T; options: { id: T; label: string; badge?: number }[]; onChange: (v: T) => void; label: string;
}) {
  const at = options.findIndex((o) => o.id === value);
  return <div className="segmented" role="tablist" aria-label={label} style={{ "--n": options.length, "--at": at } as React.CSSProperties}>
    <span className="seg-thumb" aria-hidden />
    {options.map((o) => <button key={o.id} type="button" role="tab" aria-selected={value === o.id}
      className={value === o.id ? "on" : ""} onClick={() => onChange(o.id)}>
      {o.label}{o.badge ? <span className="seg-badge">{o.badge}</span> : null}
    </button>)}
  </div>;
}

/* On-device state (mock chat, quick add, preferences) --------------------- */
const listeners = new Set<() => void>();
function emit() { listeners.forEach((l) => l()); }
function read(key: string) { try { return window.localStorage.getItem(key); } catch { return null; } }

/** JSON value kept in localStorage, shared across components, SSR-safe. */
export function useDeviceState<T>(key: string, fallback: T): [T, (next: T | ((prev: T) => T)) => void] {
  const raw = useSyncExternalStore(
    (cb) => { listeners.add(cb); window.addEventListener("storage", cb); return () => { listeners.delete(cb); window.removeEventListener("storage", cb); }; },
    () => read(key),
    () => null,
  );
  const value = (() => { if (raw === null) return fallback; try { return JSON.parse(raw) as T; } catch { return fallback; } })();
  const set = useCallback((next: T | ((prev: T) => T)) => {
    const prevRaw = read(key);
    let prev = fallback;
    try { if (prevRaw !== null) prev = JSON.parse(prevRaw) as T; } catch { /* keep fallback */ }
    const resolved = typeof next === "function" ? (next as (p: T) => T)(prev) : next;
    try { window.localStorage.setItem(key, JSON.stringify(resolved)); } catch { /* private mode */ }
    emit();
  }, [key, fallback]);
  return [value, set];
}

/** Client clock set after mount (keeps SSR markup stable). */
export function useNow(every = 60_000) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(t);
  }, [every]);
  return now;
}

export function shortDate(iso: string) {
  return new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}
