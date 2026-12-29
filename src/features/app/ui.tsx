"use client";

import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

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
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
} as const;
export type IconName = keyof typeof PATHS;

export function AppIcon({ name, size = 22, filled = false }: { name: IconName; size?: number; filled?: boolean }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill={filled ? "currentColor" : "none"}
    stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={PATHS[name]} /></svg>;
}

/* Bottom sheet ------------------------------------------------------------ */
export function Sheet({ open, onClose, title, children, tall = false }: {
  open: boolean; onClose: () => void; title: string; children: React.ReactNode; tall?: boolean;
}) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    panel.current?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return <Overlay><div className="sheet-backdrop" onClick={onClose}>
    <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={id}
      className={`sheet ${tall ? "sheet-tall" : ""}`} onClick={(e) => e.stopPropagation()}>
      <div className="sheet-grip" aria-hidden />
      <div className="sheet-head"><h2 id={id}>{title}</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><AppIcon name="close" size={18} /></button></div>
      <div className="sheet-body">{children}</div>
    </div>
  </div></Overlay>;
}

/* Segmented sub-tabs ------------------------------------------------------- */
export function Segmented<T extends string>({ value, options, onChange, label }: {
  value: T; options: { id: T; label: string; badge?: number }[]; onChange: (v: T) => void; label: string;
}) {
  return <div className="segmented" role="tablist" aria-label={label}>
    {options.map((o) => <button key={o.id} type="button" role="tab" aria-selected={value === o.id}
      className={value === o.id ? "on" : ""} onClick={() => onChange(o.id)}>
      {o.label}{o.badge ? <span className="seg-badge">{o.badge}</span> : null}
    </button>)}
  </div>;
}

/* Avatar ------------------------------------------------------------------ */
const AVATAR_COLORS = ["#ff8a65", "#9b7bea", "#5fa8e8", "#f2b632", "#f07fae", "#58b67e", "#7c8cf8", "#e57373"];
export function colorFor(seed: string) {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}
export function Avatar({ name, seed, size = 44, ring }: { name: string; seed: string; size?: number; ring?: string }) {
  return <span className="avatar" aria-hidden style={{ width: size, height: size, background: colorFor(seed), fontSize: size * 0.42,
    boxShadow: ring ? `0 0 0 3px var(--surface), 0 0 0 5px ${ring}` : undefined }}>
    {(name.trim()[0] ?? "?").toUpperCase()}
  </span>;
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
