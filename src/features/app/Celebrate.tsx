"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Overlay } from "./ui";

export type Burst = { id: number; big: boolean };

const COLORS = ["var(--accent)", "var(--gold)", "var(--good)", "#ff7aa2", "#5cc8ff"];

/** Confetti for a check-in (bigger for a perfect day) plus a short buzz on phones that support it. */
export function Celebrate({ burst }: { burst: Burst | null }) {
  const [shown, setShown] = useState<Burst | null>(null);
  const last = useRef(0);
  useEffect(() => {
    if (!burst || burst.id === last.current) return;
    last.current = burst.id;
    try { navigator.vibrate?.(burst.big ? [30, 60, 30, 60, 80] : 25); } catch { /* not supported */ }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setShown(burst);
    const t = setTimeout(() => setShown(null), burst.big ? 2200 : 1400);
    return () => clearTimeout(t);
  }, [burst]);
  const pieces = useMemo(() => {
    if (!shown) return [];
    const n = shown.big ? 90 : 36;
    // Seeded by the burst id so a re-render keeps the same pieces.
    let seed = shown.id * 9301 + 49297;
    const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    return Array.from({ length: n }, (_, i) => ({
      i, x: rnd() * 100, dx: (rnd() - 0.5) * 60, delay: rnd() * (shown.big ? 0.5 : 0.2),
      spin: (rnd() - 0.5) * 900, color: COLORS[i % COLORS.length], w: 6 + rnd() * 6, round: rnd() > 0.6,
    }));
  }, [shown]);
  if (!shown) return null;
  return <Overlay><div className={`confetti ${shown.big ? "big" : ""}`} aria-hidden>
    {pieces.map((p) => <span key={p.i} style={{
      left: `${p.x}%`, background: p.color, width: p.w, height: p.round ? p.w : p.w * 1.6, borderRadius: p.round ? "50%" : 2,
      animationDelay: `${p.delay}s`, ["--dx" as string]: `${p.dx}vw`, ["--spin" as string]: `${p.spin}deg`,
    }} />)}
  </div></Overlay>;
}
