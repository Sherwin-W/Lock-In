import { DropMark, INK, MoonMark } from "./props";
import type { Need } from "../types";

/** Small illustrated symbols for the four meters. */
export function NeedIcon({ need, size = 18 }: { need: Need | "happiness"; size?: number }) {
  return <svg viewBox="-11 -11 22 22" width={size} height={size} aria-hidden="true">{need === "food"
    ? <g stroke={INK.warm} strokeWidth="1.7" strokeLinejoin="round"><path d="M-7-1q1-6 5-5 2-4 6-1 4-1 5 6Z" fill="#f4c96b" /><path d="M-10-1h20q0 9-8 9h-4q-8 0-8-9Z" fill="#ef8f6b" /></g>
    : need === "water" ? <g transform="translate(0 -1)"><DropMark /></g>
      : need === "energy" ? <MoonMark />
        : <path d="M0 8C-9 2-10-3-8-6s6-3 8 1c2-4 6-4 8-1S9 2 0 8Z" fill="#f286b0" stroke={INK.pink} strokeWidth="1.7" strokeLinejoin="round" />}</svg>;
}

/** A heart that fills up with happiness. */
export function HeartGauge({ value, size = 17 }: { value: number; size?: number }) {
  const d = "M0 8C-9 2-10-3-8-6s6-3 8 1c2-4 6-4 8-1S9 2 0 8Z";
  const cut = 8 - (Math.max(0, Math.min(100, value)) / 100) * 15.5;
  return <svg viewBox="-11 -10 22 20" width={size} height={size * 0.91} aria-hidden="true">
    <path d={d} fill="#fffdf6" /><path d={d} fill="#f286b0" style={{ clipPath: `inset(${((cut + 10) / 20) * 100}% 0 0 0)`, clipRule: "nonzero", transformBox: "view-box" }} />
    <path d={d} fill="none" stroke={INK.pink} strokeWidth="1.9" strokeLinejoin="round" /></svg>;
}
