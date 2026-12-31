"use client";

import { useEffect, useRef, useState } from "react";
import { PillarCreature } from "./PillarCreature";
import type { PillarState } from "./pillars";

const C = 160;
const R = 96;
function point(i: number, k: number) {
  const a = (-90 + i * 60) * Math.PI / 180;
  return [C + Math.cos(a) * R * k, C + Math.sin(a) * R * k] as const;
}
const ring = (k: number) => Array.from({ length: 6 }, (_, i) => point(i, k).join(",")).join(" ");

function press(fn: () => void) {
  return {
    role: "button", tabIndex: 0, onClick: fn,
    onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fn(); } },
  } as const;
}

/** Slides numbers to their new values; from the centre the first time. */
function useSlide(target: number[], ms = 650) {
  const [shown, setShown] = useState(() => target.map(() => 0));
  const now = useRef(shown);
  const key = target.join();
  useEffect(() => {
    const to = key.split(",").map(Number), from = now.current;
    const show = (v: number[]) => { now.current = v; setShown(v); };
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0, start = 0;
    const step = (t: number) => {
      start ||= t;
      const k = still ? 1 : Math.min(1, (t - start) / ms), ease = 1 - (1 - k) ** 3;
      show(k === 1 ? to : to.map((v, i) => from[i] + (v - from[i]) * ease));
      if (k < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [key, ms]);
  return shown;
}

/** How far from a dot a tap still counts, in drawing units. */
const NEAR = 34;

/**
 * Six-pillar radar. Each corner has the pillar's creature (opens its evolution)
 * and its name with an info marker (opens what counts toward it). Each dot
 * opens a small tooltip with the score.
 */
export function Hexagon({ states, onPick, onInfo, label = "Pillars" }: {
  states: PillarState[]; onPick?: (i: number) => void; onInfo: (i: number) => void; label?: string;
}) {
  const reach = useSlide(states.map((s) => s.radius));
  const shape = reach.map((k, i) => point(i, k).join(",")).join(" ");
  const [tip, setTip] = useState<number | null>(null);
  useEffect(() => {
    if (tip === null) return;
    const away = (e: PointerEvent) => { if (!(e.target as Element).closest?.(".hex-dot, .hex-area")) setTip(null); };
    // Escape closes the tooltip first, not the sheet it may be in.
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopImmediatePropagation(); setTip(null); } };
    document.addEventListener("pointerdown", away);
    window.addEventListener("keydown", key, true);
    return () => { document.removeEventListener("pointerdown", away); window.removeEventListener("keydown", key, true); };
  }, [tip]);
  const toggle = (i: number) => setTip((t) => t === i ? null : i);

  /** Low scores sit close together near the centre: a tap goes to the nearest dot. */
  function tapNear(e: React.MouseEvent<SVGElement>) {
    const box = e.currentTarget.ownerSVGElement!.getBoundingClientRect(), unit = 320 / box.width;
    const x = (e.clientX - box.left) * unit, y = (e.clientY - box.top) * unit - 8;
    const far = reach.map((k, i) => { const [px, py] = point(i, k); return Math.hypot(px - x, py - y); });
    const i = far.indexOf(Math.min(...far));
    if (far[i] <= NEAR) toggle(i); else setTip(null);
  }

  return <div className="hex-wrap"><svg viewBox="0 -8 320 346" className="hexagon" role="group"
    aria-label={`${label}: ${states.map((s) => `${s.pillar.name} form ${s.stage + 1}`).join(", ")}`}>
    <defs>
      <linearGradient id="hex-fill" x1="0" y1="0" x2="1" y2="1">
        {states.map((s, i) => <stop key={s.pillar.id} offset={`${(i / 5) * 100}%`} stopColor={s.pillar.color} />)}
      </linearGradient>
    </defs>
    {[1, 0.75, 0.5, 0.25].map((k) => <polygon key={k} points={ring(k)} className="hex-ring" />)}
    {states.map((s, i) => { const [x, y] = point(i, 1); return <line key={s.pillar.id} x1={C} y1={C} x2={x} y2={y} className="hex-axis" />; })}
    <polygon points={shape} fill="url(#hex-fill)" opacity=".38" />
    <polygon points={shape} fill="none" className="hex-shape" />
    <polygon points={ring(1.08)} className="hex-area" onClick={tapNear} />
    {states.map((s, i) => { const [x, y] = point(i, reach[i]); return <g key={s.pillar.id} className={`hex-dot ${tip === i ? "on" : ""}`}
      transform={`translate(${x} ${y})`} aria-label={`${s.pillar.name} score: ${s.points} points`} aria-expanded={tip === i} {...press(() => toggle(i))}
      onClick={tapNear}>
      <circle r="13" fill="transparent" /><circle className="hex-dot-ring" r="10" fill={s.pillar.color} />
      <circle className="hex-dot-face" r="6" fill={s.pillar.color} stroke="var(--surface)" strokeWidth="2" />
    </g>; })}
    {states.map((s, i) => {
      const [x, y] = point(i, 1.36);
      return <g key={s.pillar.id} transform={`translate(${x - 26} ${y - 30})`}>
        <g className="hex-node" aria-label={`${s.pillar.name}: ${s.pillar.stages[s.stage]}`} {...press(() => (onPick ?? onInfo)(i))}>
          <circle cx="26" cy="26" r="25" fill={s.pillar.light} />
          <PillarCreature pillar={s.pillar.id} stage={s.stage} size={52} />
        </g>
        <g className="hex-info" aria-label={`What counts toward ${s.pillar.name}`} {...press(() => onInfo(i))}>
          <rect x="-8" y="52" width="68" height="18" rx="9" className="hex-chip" />
          <text x="20" y="65" textAnchor="middle" className="hex-label" fill={s.pillar.deep}>{s.pillar.name}</text>
          <circle cx="50" cy="61" r="6" fill={s.pillar.color} />
          <text x="50" y="64.5" textAnchor="middle" className="hex-i">i</text>
        </g>
      </g>;
    })}
  </svg>
    {tip !== null && <DotTip key={tip} state={states[tip]} at={point(tip, reach[tip])} />}
  </div>;
}

function DotTip({ state: s, at: [x, y] }: { state: PillarState; at: readonly [number, number] }) {
  return <div className="hex-tip" role="status" style={{ "--x": `${(x / 320) * 100}%`, "--y": `${((y + 8) / 346) * 100}%`, "--p": s.pillar.color } as React.CSSProperties}>
    <span className="hex-tip-arrow" aria-hidden />
    <div className="hex-tip-box">
      <strong><i aria-hidden />{s.pillar.name}</strong>
      <span>{s.points} {s.points === 1 ? "point" : "points"} · Lv {s.stage + 1}</span>
      <small>{s.next === null ? "Final form reached" : `${s.next - s.points} more to ${s.pillar.stages[s.stage + 1]}`}</small>
    </div>
  </div>;
}
