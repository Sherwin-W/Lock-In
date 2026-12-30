/**
 * The garden's props: small vector drawings in the creatures' style (flat
 * colour, one shade, an outline in a darker tone of the same hue, light from
 * the upper left). Each is drawn around (0,0) = the middle of its base, so a
 * scene places it with <At>. Plain SVG, usable on the server or client.
 */
import type { ReactNode } from "react";

export const INK = { wood: "#6d4a2c", stone: "#746c72", leaf: "#3f6b45", lilac: "#5b4690", warm: "#8f4a2c", blue: "#2f6488", pink: "#99406a", gold: "#86611a", cloth: "#8a7390" };
const WOOD = "#cfa06b", WOOD_D = "#b28250", WOOD_L = "#e2bd8c";

export function At({ x, y, s = 1, flip = false, children }: { x: number; y: number; s?: number; flip?: boolean; children: ReactNode }) {
  return <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}>{children}</g>;
}
/** Outlined group. */
function L({ c, w = 2.1, children }: { c: string; w?: number; children: ReactNode }) {
  return <g stroke={c} strokeWidth={w} strokeLinejoin="round" strokeLinecap="round">{children}</g>;
}
export function Shade({ rx, ry = rx * 0.3, x = 0, y = 0 }: { rx: number; ry?: number; x?: number; y?: number }) {
  return <ellipse cx={x} cy={y} rx={rx} ry={ry} fill="#4b6b3a" opacity=".2" />;
}

/* Plants ------------------------------------------------------------------ */
const LEAVES = {
  green: ["#8cc27a", "#6fa963", "#a9d694", INK.leaf],
  deep: ["#74ad74", "#5a9360", "#8fc28a", INK.leaf],
  lilac: ["#b9a0ec", "#9a7fd6", "#d3c2f7", INK.lilac],
  pink: ["#f3a5c5", "#df83ab", "#fbc9dd", INK.pink],
} as const;
export type LeafKind = keyof typeof LEAVES;

export function Trunk({ h = 40 }: { h?: number }) {
  return <L c={INK.wood}><path d={`M-7 0c3-6 3-14 2-${h}h10c-1 ${h - 14} 0 ${h - 6} 3 ${h}q-7 4-15 0Z`} fill={WOOD_D} /><path d={`M1-${h * 0.35}q5-2 6-8`} fill="none" /></L>;
}
export function Canopy({ kind = "green" }: { kind?: LeafKind }) {
  const [c, d, l, ink] = LEAVES[kind];
  return <L c={ink}>
    <path d="M-30-28c-14 0-20-15-10-24-6-13 6-25 18-21 5-14 28-15 34-2 14-6 28 6 22 20 12 7 8 25-7 26-5 9-19 10-26 3-8 8-26 8-31-2Z" fill={c} />
    <path d="M-30-29c7 3 14 0 17-5 6 6 18 5 22-1 8 5 20 3 24-7 6 4 5 14-6 15-5 8-19 9-26 2-8 8-26 7-31-4Z" fill={d} stroke="none" />
    <path d="M-22-60q4-7 11-7M4-68q6-3 11 0M-32-46q0-4 3-7" fill="none" stroke={l} strokeWidth="3.2" />
  </L>;
}
export function Tree({ kind, h = 40 }: { kind?: LeafKind; h?: number }) {
  return <g><Shade rx={26} x={5} /><Trunk h={h} /><g transform={`translate(0 ${36 - h})`}><Canopy kind={kind} /></g></g>;
}
export function Bush({ kind = "green", berries }: { kind?: LeafKind; berries?: string }) {
  const [c, d, l, ink] = LEAVES[kind];
  return <g><Shade rx={24} x={3} /><L c={ink}>
    <path d="M-22 0c-9-3-8-15 1-16-1-10 12-15 18-7 7-8 21-3 19 7 10 1 11 14 2 16q-20 4-40 0Z" fill={c} />
    <path d="M-22-1c6-1 9-3 10-6 6 4 14 3 17-1 5 4 12 3 15-2 5 3 4 9-2 10q-20 4-40-1Z" fill={d} stroke="none" />
    <path d="M-13-17q3-4 7-3M7-19q4-2 7 1" fill="none" stroke={l} strokeWidth="2.6" />
    {berries && <g fill={berries} strokeWidth="1.4">{[[-13, -9], [-2, -14], [9, -8], [15, -13]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="2.7" />)}</g>}
  </L></g>;
}
export function Tuft({ c = "#7fb166" }: { c?: string }) {
  return <path d="M-6 0q-1-6-4-8M-2 0q0-8-1-12M2 0q1-7 5-10M6 0q1-4 4-5" fill="none" stroke={c} strokeWidth="2.2" strokeLinecap="round" />;
}
export function Flower({ c = "#f3a5c5", ink = INK.pink, h = 13 }: { c?: string; ink?: string; h?: number }) {
  return <g>
    <path d={`M0 0V-${h}M0-3q-5 0-6-5M0-4q5-1 5-5`} fill="none" stroke={INK.leaf} strokeWidth="1.9" strokeLinecap="round" />
    <g transform={`translate(0 -${h + 2})`} stroke={ink} strokeWidth="1.4">
      {[0, 72, 144, 216, 288].map((a) => <circle key={a} cx="0" cy="-3.6" r="3" fill={c} transform={`rotate(${a})`} />)}
      <circle r="2.2" fill="#ffd97a" /></g>
  </g>;
}
export function Tulip({ c = "#ee7ba6", ink = INK.pink }: { c?: string; ink?: string }) {
  return <g><path d="M0 0V-14M0-2q-6-1-7-8M0-2q6-1 6-7" fill="none" stroke={INK.leaf} strokeWidth="1.9" strokeLinecap="round" />
    <path d="M-5-22l3 3 2-4 2 4 3-3v5q-1 5-5 5t-5-5Z" fill={c} stroke={ink} strokeWidth="1.5" strokeLinejoin="round" /></g>;
}
export function Rock({ moss = false }: { moss?: boolean }) {
  return <g><Shade rx={17} x={3} /><L c={INK.stone}>
    <path d="M-15 1c-3-7 1-15 9-16 9-3 18 2 20 9 1 5-1 7-4 8q-13 3-25-1Z" fill="#d3ced0" />
    <path d="M-15 1c5 0 12-1 15-5 5 1 10 0 13-3 2 5 0 8-3 9q-13 3-25-1Z" fill="#b5aeb4" stroke="none" />
    {moss && <path d="M-9-14c6-3 13-2 17 2-3 4-7 1-9 3s-7 0-8-5Z" fill="#93c57d" stroke={INK.leaf} strokeWidth="1.5" />}
  </L></g>;
}
export function Slab({ rx = 13, ry = 6 }: { rx?: number; ry?: number }) {
  return <g><ellipse cy="2" rx={rx} ry={ry} fill="#a59da3" /><ellipse rx={rx} ry={ry} fill="#d9d4d3" stroke={INK.stone} strokeWidth="1.6" /></g>;
}
export function Fence({ n = 4 }: { n?: number }) {
  return <L c={INK.wood} w={1.9}>
    <path d={`M-4-9h${n * 13}v4h-${n * 13}ZM-4-18h${n * 13}v4h-${n * 13}Z`} fill={WOOD} />
    {Array.from({ length: n }, (_, i) => <path key={i} d={`M${i * 13} 0v-20l3.5-4 3.5 4v20Z`} fill={WOOD_L} />)}
  </L>;
}

/* Mind: a reading nook ------------------------------------------------------ */
export function Books() {
  return <g><Shade rx={17} x={2} /><L c={INK.lilac} w={1.8}>
    <path d="M-15-7h28q3 3 0 7h-28q-3-3 0-7Z" fill="#8c6fd8" /><path d="M-11-5h25v3h-25" fill="#fff8e6" strokeWidth="1.1" />
    <path d="M-12-14h26q3 3 0 7h-26q-3-3 0-7Z" fill="#f2b24a" /><path d="M-12-12h23v3h-23" fill="#fff8e6" strokeWidth="1.1" />
    <path d="M-14-21h24q3 3 0 7h-24q-3-3 0-7Z" fill="#7bb8d8" /><path d="M-10-19h21v3h-21" fill="#fff8e6" strokeWidth="1.1" />
  </L></g>;
}
export function Desk() {
  return <g><Shade rx={30} x={3} /><L c={INK.wood}>
    <path d="M-23-18v19h5v-19M18-18v19h5v-19" fill={WOOD_D} />
    <path d="M-28-24h56v7h-56Z" fill={WOOD} /><path d="M-24-31h48l4 7h-56Z" fill={WOOD_L} />
  </L><L c={INK.lilac} w={1.7}>
    <path d="M-9-29q5-5 10-1 5-4 10 1v-8q-5-4-10 0-5-4-10 0Z" fill="#fff8e6" /><path d="M1-30v-8" fill="none" /><path d="M-6-34h4M4-34h4" fill="none" strokeWidth="1.2" />
    <path d="M-20-28h5v-6h-5Z" fill="#8c6fd8" /><path d="M-18-34l-3-9M-17-34l2-10" fill="none" stroke="#e39a3c" />
  </L></g>;
}
export function Lantern({ on = "#ffe08a" }: { on?: string }) {
  return <L c={INK.lilac} w={1.8}><path d="M0-22v5" fill="none" /><path d="M-6-17h12l2 4h-16Z" fill="#7d63c9" /><path d="M-6-13h12v11h-12Z" fill={on} /><path d="M0-13v11" fill="none" strokeWidth="1.2" /><path d="M-7-2h14v3h-14Z" fill="#7d63c9" /></L>;
}
export function Rug({ rx = 44, ry = 17, c, trim, ink }: { rx?: number; ry?: number; c: string; trim: string; ink: string }) {
  return <g><ellipse rx={rx} ry={ry} fill={c} stroke={ink} strokeWidth="1.9" /><ellipse rx={rx * 0.82} ry={ry * 0.78} fill="none" stroke={trim} strokeWidth="2.4" strokeDasharray="6 5" strokeLinecap="round" /></g>;
}

/* Rest: water and a hammock ------------------------------------------------- */
export function HammockPosts() {
  return <g><Shade rx={10} x={-45} /><Shade rx={10} x={47} /><L c={INK.wood}>
    <path d="M-50 1l2-46q3-3 6 0l1 46q-4 3-9 0Z" fill={WOOD_D} /><path d="M42 1l1-46q3-3 6 0l2 46q-4 3-9 0Z" fill={WOOD_D} /></L></g>;
}
export function HammockCloth() {
  return <L c={INK.blue}><path d="M-44-38Q0-2 44-38l-3 9Q0 14-41-29Z" fill="#8cc3ea" />
    <path d="M-26-26l5 13M-9-19l2 14M9-19l-2 14M26-26l-5 13" stroke="#f4fbff" strokeWidth="4.5" fill="none" />
    <path d="M-44-38Q0-2 44-38" fill="none" /><path d="M-41-29Q0 14 41-29" fill="none" />
    <path d="M-36-34q3-9 14-8 9 2 9 12-12-1-23-4Z" fill="#fff" /></L>;
}
export function Cushion({ c, ink }: { c: string; ink: string }) {
  return <L c={ink} w={1.8}><path d="M-19-2q-3-9 4-10 15-3 30 0 7 1 4 10-2 6-19 6t-19-6Z" fill={c} /><path d="M-13-9q13-2 26 0" fill="none" stroke="#fff" opacity=".65" strokeWidth="2.4" /></L>;
}
export function Falls() {
  return <g><L c={INK.stone}><path d="M-30 2c-6-14 0-30 10-34 6-12 30-12 38-1 12 4 16 22 10 35Z" fill="#c9c6d0" /><path d="M8 2c8-6 12-18 9-34 12 5 16 21 11 34Z" fill="#a9a5b3" stroke="none" />
    <path d="M-20-31c6-10 28-12 37-2-4 6-10 3-13 5s-9 2-12-1-8 2-12-2Z" fill="#93c57d" stroke={INK.leaf} strokeWidth="1.6" /></L>
    <L c={INK.blue} w={1.7}><path d="M-10-27q8-4 15 0l2 31q-9 4-19 0Z" fill="#9fd6f2" /><path d="M-5-20v16M1-22v12M3-5v6" stroke="#fff" strokeWidth="2.2" fill="none" /></L></g>;
}

/* Body: a training yard ------------------------------------------------------ */
export function PullUpBar() {
  return <g><Shade rx={8} x={-25} /><Shade rx={8} x={29} /><L c={INK.warm}>
    <path d="M-30 1v-56q3-3 6 0v56q-3 2-6 0ZM24 1v-56q3-3 6 0v56q-3 2-6 0Z" fill="#e08a5e" />
    <path d="M-34-53h68q3 2 0 5h-68q-3-3 0-5Z" fill="#d8d2d2" stroke={INK.stone} />
    <path d="M-13-49v12M13-49v12" stroke={INK.warm} fill="none" /><circle cx="-13" cy="-32" r="5.5" fill="none" stroke="#e9b44c" strokeWidth="3" /><circle cx="13" cy="-32" r="5.5" fill="none" stroke="#e9b44c" strokeWidth="3" />
  </L></g>;
}
export function FirePit() {
  return <g><ellipse cy="1" rx="19" ry="8" fill="#6b4a40" opacity=".5" /><L c={INK.wood} w={1.8}><path d="M-13 0l20-7 3 4-20 7ZM13 1l-20-8-3 4 20 8Z" fill={WOOD_D} /></L>
    <g>{[[-16, 1], [-9, 6], [1, 8], [11, 6], [17, 0]].map(([x, y]) => <path key={x} transform={`translate(${x} ${y})`} d="M-5 2q-1-7 5-7t5 7q-5 2-10 0Z" fill="#cfc8cb" stroke={INK.stone} strokeWidth="1.7" />)}</g></g>;
}
export function Flame() {
  return <L c={INK.warm} w={1.9}><path d="M-10 0c-5-9 1-14 3-22 3 3 4 6 4 9 3-5 3-11 1-18 9 5 14 15 13 23q0 8-7 10-8 3-14-2Z" fill="#ff8a4f" /><path d="M-4 1c-3-6 1-9 3-14 5 4 7 8 6 12-1 4-6 5-9 2Z" fill="#ffd166" stroke="none" /></L>;
}
export function Dumbbell() {
  return <g><Shade rx={14} y={1} /><L c={INK.stone} w={1.8}><path d="M-8-6h16v4h-16Z" fill="#d8d2d2" /><path d="M-14-10h6v12h-6ZM8-10h6v12h-6Z" fill="#f08a62" stroke={INK.warm} /></L></g>;
}
export function Kettlebell() {
  return <g><Shade rx={10} y={1} /><L c={INK.warm} w={1.8}><path d="M-5-12q0-7 5-7t5 7" fill="none" strokeWidth="4.5" /><path d="M-5-12q0-7 5-7t5 7" fill="none" stroke="#c96a48" strokeWidth="2" /><path d="M-9-5q0-8 9-8t9 8-9 7-9-7Z" fill="#e37a55" /></L></g>;
}
export function LogSeat() {
  return <g><Shade rx={20} x={2} y={1} /><L c={INK.wood}><path d="M-16-11h30q5 5 0 11h-30Z" fill={WOOD_D} /><ellipse cx="-16" cy="-5.5" rx="4.5" ry="5.6" fill={WOOD_L} /><path d="M-6-7h9M2-3h8" fill="none" strokeWidth="1.5" /></L></g>;
}

/* Heart: a place to sit together ---------------------------------------------- */
export function RoseArch() {
  return <g><Shade rx={9} x={-31} /><Shade rx={9} x={34} />
    <L c={INK.wood}><path d="M-36 0v-42q0-32 36-32t36 32v42h-6v-41q0-27-30-27t-30 27v41Z" fill="#f4ead9" /><path d="M-36-14h6M-36-28h6M30-14h6M30-28h6M-22-65l4 5M22-65l-4 5M0-74v6" fill="none" strokeWidth="1.5" /></L>
    <L c={INK.leaf} w={1.7}><path d="M-41-34c-6-20 8-42 30-46 24-8 50 8 52 32 2 8-4 14-9 8-3-16-14-28-32-28s-28 10-31 28c-2 9-8 12-10 6Z" fill="#8cc27a" /></L>
    <g fill="#f59cc0" stroke={INK.pink} strokeWidth="1.5">{[[-37, -38, 6], [-31, -56, 7], [-15, -70, 6], [3, -76, 7.5], [20, -68, 6], [33, -54, 7], [37, -38, 5.5]].map(([x, y, r], i) => <g key={x}><circle cx={x} cy={y} r={r} fill={i % 2 ? "#fbd0e0" : "#f286b0"} /><path d={`M${x - r * 0.45} ${y}q${r * 0.45}-${r * 0.6} ${r * 0.9} 0`} fill="none" /></g>)}</g></g>;
}
export function Bench() {
  return <g><Shade rx={29} x={2} y={1} /><L c={INK.pink} w={2}>
    <path d="M-23-8v10h4v-10M19-8v10h4v-10" fill="#e9c4cf" /><path d="M-26-27q26-6 52 0v7q-26-5-52 0ZM-26-18q26-5 52 0v5q-26-4-52 0Z" fill="#fff1ee" /><path d="M-28-11h56v5h-56Z" fill="#fbdce2" />
    <path d="M0-20c-5-4-6-6-4-8s4-1 4 1c0-2 2-3 4-1s1 4-4 8Z" fill="#f286b0" strokeWidth="1.3" /></L></g>;
}

/* Craft: an open workshop --------------------------------------------------------- */
export function ToolWall() {
  return <g><Shade rx={42} x={4} /><L c={INK.wood}>
    <path d="M-40 1v-60h5v60M35 1v-60h5v60" fill={WOOD_D} /><path d="M-36-54h72v30h-72Z" fill="#ecd3a4" /><path d="M-36-44h72M-36-34h72" stroke="#d8b985" strokeWidth="1.5" /></L>
    <L c={INK.gold}><path d="M-46-56l8-15h76l8 15Z" fill="#f4c04d" /><path d="M-31-71l-6 15h13l3-15ZM-5-71l-2 15h14l-2-15ZM21-71l3 15h13l-6-15Z" fill="#fff3d2" stroke="none" /><path d="M-46-56l8-15h76l8 15Z" fill="none" /></L>
    <L c={INK.stone} w={1.7}><path d="M-27-48v18" stroke={INK.wood} strokeWidth="3" /><path d="M-33-50h12v5h-12Z" fill="#c4bfc6" />
      <path d="M-8-50q-4 1-3 6l3 3v11h4v-11l3-3q1-5-3-6v5h-4Z" fill="#c4bfc6" />
      <path d="M12-49h13l-2 11h-9ZM16-38v8h5v-8" fill="#e8895c" stroke={INK.warm} /></L></g>;
}
export function Workbench() {
  return <g><Shade rx={33} x={3} y={1} /><L c={INK.wood}><path d="M-26-15v17h6v-17M20-15v17h6v-17" fill={WOOD_D} /><path d="M-20-6h40v3h-40Z" fill={WOOD_D} /><path d="M-31-21h62v7h-62Z" fill={WOOD} /><path d="M-27-28h54l4 7h-62Z" fill={WOOD_L} /></L>
    <g transform="translate(-13 -29)" stroke={INK.gold} strokeWidth="1.6"><Gear r={7} /></g>
    <L c={INK.gold} w={1.6}><path d="M9-26h12v-9h-12Z" fill="#fff3d2" /><path d="M12-35l-1-9M16-35v-11M19-35l2-8" fill="none" stroke="#5fa8c8" strokeWidth="2.2" /></L></g>;
}
export function Gear({ r = 8, c = "#f4c04d" }: { r?: number; c?: string }) {
  return <g>{[0, 45, 90, 135, 180, 225, 270, 315].map((a) => <rect key={a} x={-r * 0.2} y={-r * 1.28} width={r * 0.4} height={r * 0.5} rx="1" fill={c} transform={`rotate(${a})`} />)}<circle r={r} fill={c} /><circle r={r * 0.36} fill="#fff3d2" /></g>;
}
export function PaintPots() {
  return <g><Shade rx={16} y={1} />{[[-9, "#ef7d6a"], [2, "#6fb7d6"], [13, "#f4c04d"]].map(([x, c]) => <L key={x} c={INK.stone} w={1.6}><path d={`M${Number(x) - 5}-9h10l-1 10q-4 1.5-8 0Z`} fill="#efe9e6" /><ellipse cx={x} cy="-9" rx="5" ry="2.2" fill={c as string} /></L>)}</g>;
}

/* Grit: things that climb and keep growing ------------------------------------------ */
export function Trellis() {
  return <g><Shade rx={34} x={3} /><L c={INK.wood} w={1.9}><path d="M-30 1v-64h4v64M-2 1v-68h4v68M26 1v-64h4v64" fill={WOOD_L} /><path d="M-33-20h66v4h-66ZM-33-38h66v4h-66ZM-33-56h66v4h-66Z" fill={WOOD_L} /></L>
    <path d="M-28 1c12-14-6-22 6-34s-2-20 10-28M8 1c-8-16 12-20 4-34s8-18 8-30" fill="none" stroke={INK.leaf} strokeWidth="2.6" strokeLinecap="round" />
    <L c={INK.leaf} w={1.5}>{[[-20, -10, 30], [-26, -24, 200], [-16, -36, -10], [-22, -48, 180], [-8, -60, 20], [4, -10, 190], [14, -20, 10], [8, -34, 180], [18, -44, -10], [22, -62, 20], [-32, -4, 170], [16, -66, 200]].map(([x, y, a], i) => <path key={i} transform={`translate(${x} ${y}) rotate(${a})`} d="M0 0q4-8 13-5-3 9-13 5Z" fill={i % 3 ? "#7dbb71" : "#a5d592"} />)}</L>
    <g>{[[-12, -46], [12, -52], [-24, -34]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="3.2" fill="#fff6d8" stroke={INK.gold} strokeWidth="1.4" />)}</g></g>;
}
export function Sapling({ s = 1 }: { s?: number }) {
  return <g transform={`scale(${s})`}><Shade rx={12} y={1} /><path d="M-11 2q0-7 11-7t11 7q-11 3-22 0Z" fill="#a67c55" stroke={INK.wood} strokeWidth="1.8" />
    <path d="M7 1v-34" stroke={INK.wood} strokeWidth="3" strokeLinecap="round" /><path d="M0-3q-1-16 1-33" stroke={INK.leaf} strokeWidth="2.8" fill="none" strokeLinecap="round" /><path d="M0-17l7-3" stroke="#f1e2bd" strokeWidth="2.2" />
    <L c={INK.leaf} w={1.7}><path d="M1-36q-13 1-16-10 13-3 16 10ZM1-36q12-1 13-12-13-1-13 12ZM0-22q-10 1-13-7 10-3 13 7Z" fill="#8fcb80" /><path d="M1-36q-5-11 1-18 7 8-1 18Z" fill="#a9d694" /></L></g>;
}
export function WateringCan() {
  return <g><Shade rx={13} y={1} /><L c={INK.leaf} w={1.8}><path d="M8-9l11-9 3 3-11 13" fill="#79bd9a" /><path d="M-9-13q-9 0-8 6t7 5" fill="none" strokeWidth="2.6" /><path d="M-9-14h18l1 15q-10 2-20 0Z" fill="#79bd9a" /><path d="M-6-9h9" stroke="#c5e8d4" strokeWidth="2.4" /></L></g>;
}
export function Cairn() {
  return <g><Shade rx={15} y={1} /><L c={INK.stone} w={1.8}><path d="M-14 1q-3-9 5-9h17q8 1 5 9-13 3-27 0Z" fill="#c4bfc6" /><path d="M-9-8q-3-8 4-8h11q6 1 3 8Z" fill="#d9d4d3" /><path d="M-5-16q-1-6 5-6t5 6Z" fill="#c4bfc6" /></L><g transform="translate(1 -21)"><path d="M0 0v-6M0-5q-6 0-6-6 6 0 6 6ZM0-5q5-1 5-6-5 0-5 6Z" fill="#8fcb80" stroke={INK.leaf} strokeWidth="1.5" strokeLinejoin="round" /></g></g>;
}

/* Shared places --------------------------------------------------------------------- */
export function Kitchen() {
  return <g><Shade rx={74} ry={13} x={5} y={2} />
    <L c={INK.wood}><path d="M-62 0v-76h6v76M56 0v-76h6v76" fill={WOOD_D} />
      <path d="M-57-72h114v48h-114Z" fill="#e9cda0" /><path d="M-30-72v40M0-72v40M30-72v40" stroke="#d9b986" strokeWidth="1.5" />
      <path d="M-56-50h112v5h-112Z" fill={WOOD_L} /></L>
    <L c={INK.stone} w={1.7}><path d="M-46-50v-8q6-3 11 0v8Z" fill="#f7efe6" /><path d="M-30-50v-6q6-3 11 0v6Z" fill="#8fc6dc" /><path d="M20-50v-9h9v9Z" fill="#f3b9a0" /><path d="M34-50q0-10 7-10t7 10Z" fill="#9ccf8c" stroke={INK.leaf} /></L>
    {/* counter */}
    <L c={INK.wood}><path d="M-60-26h120v27q-60 5-120 0Z" fill={WOOD} /><path d="M-40-25v27M-20-25v28M0-25v28M20-25v28M40-25v27" stroke={WOOD_D} strokeWidth="1.6" /><path d="M-60-26h120v27q-60 5-120 0Z" fill="none" /><path d="M-64-33h128l3 8h-134Z" fill="#f3e2c3" /></L>
    {/* stew pot */}
    <L c={INK.warm}><path d="M-15-46h30v12q-15 5-30 0Z" fill="#e8805a" /><path d="M-18-48q18-5 36 0v4q-18 4-36 0Z" fill="#f3a07c" /><path d="M-19-41h-4M19-41h4" fill="none" strokeWidth="3" /></L>
    {/* fruit and bread */}
    <L c={INK.warm} w={1.7}><path d="M-52-33q0-9 11-9t11 9Z" fill="#eebf7c" /><path d="M-46-39l2 3M-40-41l2 4" fill="none" /></L>
    <L c={INK.wood} w={1.7}><circle cx="36" cy="-40" r="4.5" fill="#ef7d6a" /><circle cx="45" cy="-41" r="4.5" fill="#f4c04d" /><circle cx="41" cy="-44" r="4.5" fill="#9ccf8c" /><path d="M29-39h23l-3 7h-17Z" fill={WOOD_L} /></L>
    {/* awning */}
    <L c={INK.warm}><path d="M-70-72l10-22h120l10 22q-6 9-14 0-6 9-14 0-6 9-14 0-6 9-14 0-6 9-14 0-6 9-14 0-6 9-14 0-6 9-14 0-6 9-14 0-6 9-14 0Z" fill="#fff4e2" />
      <path d="M-56-72l7-22h13l-6 22q-6 9-14 0ZM-28-72l4-22h12l-2 22q-6 9-14 0ZM0-72v-22h12l2 22q-6 9-14 0ZM28-72l-4-22h13l5 22q-6 9-14 0Z" fill="#ef8f6b" stroke="none" />
      <path d="M-70-72l10-22h120l10 22q-6 9-14 0-6 9-14 0-6 9-14 0-6 9-14 0-6 9-14 0-6 9-14 0-6 9-14 0-6 9-14 0-6 9-14 0-6 9-14 0Z" fill="none" /></L>
    {/* hanging sign: a bowl */}
    <L c={INK.wood} w={1.9}><path d="M-9-92v5M9-92v5" fill="none" /><circle cy="-96" r="14" fill="#f7e6c6" /></L>
    <L c={INK.warm} w={1.6}><path d="M-8-98h16q0 9-8 9t-8-9Z" fill="#ef8f6b" /><path d="M-3-101q-2-2 0-4M3-101q-2-2 0-4" fill="none" /></L></g>;
}
export function Bowl({ food = true }: { food?: boolean }) {
  return <L c={INK.warm} w={1.9}>{food && <path className="bowl-food" d="M-12-8q2-8 7-6 3-5 8-1 7-2 9 7Z" fill="#f4c96b" />}<path d="M-15-8h30q-1 11-9 11h-12q-8 0-9-11Z" fill="#ef8f6b" /><path d="M-10-4q1 4 4 5" stroke="#fbd0bd" fill="none" /></L>;
}
export function PondWater() {
  return <g><path d="M-78 4c-6-24 22-40 52-36 20-10 62-8 82 8 24 8 30 34 8 44-22 16-60 18-84 14-30 4-56-8-58-30Z" fill="#e9d9b0" stroke="#c0a673" strokeWidth="2" />
    <path d="M-68 4c-4-18 20-32 45-28 20-8 56-6 72 6 20 7 24 26 7 34-20 13-52 14-74 11-26 3-48-6-50-23Z" fill="#8fcdea" stroke={INK.blue} strokeWidth="2.2" />
    <path d="M-66 9c10 10 30 13 48 10 22 4 52 2 72-10 6-3 9-8 9-13 6 8 4 16-7 22-20 13-52 14-74 11-24 3-44-5-48-20Z" fill="#6fb6dc" />
    <path d="M-40-10q10-5 20-2M8-15q12-3 24 2" stroke="#e8f8ff" strokeWidth="3" fill="none" strokeLinecap="round" /></g>;
}
export function Lily({ flower = false }: { flower?: boolean }) {
  return <g><path d="M0 0l11-3a12 6 0 1 1-7-4Z" fill="#7dbb71" stroke={INK.leaf} strokeWidth="1.6" strokeLinejoin="round" />
    {flower && <g transform="translate(-3 -3)" stroke={INK.pink} strokeWidth="1.3" strokeLinejoin="round"><path d="M0 0q-8-1-7-7 6 0 7 7ZM0 0q8-1 7-7-6 0-7 7Z" fill="#fbd0e0" /><path d="M0 1q-5-6 0-11 5 5 0 11Z" fill="#fff" /></g>}</g>;
}
export function Reeds() {
  return <L c={INK.leaf} w={1.7}><path d="M-6 0q-3-14-8-20M0 0q0-18 2-28M6 0q2-12 9-17" fill="none" strokeWidth="2.6" /><path d="M-1-26q3-2 6 0l-1 11h-4ZM-17-20q2-3 5-2l2 9-4 1Z" fill="#b07a4a" stroke={INK.wood} /></L>;
}
/** A signpost used where a place has no roof to hang its sign from. */
export function SignPost({ children }: { children: ReactNode }) {
  return <g><Shade rx={8} x={2} y={1} /><L c={INK.wood} w={1.9}><path d="M-2.5 1v-26h5v26Z" fill={WOOD_D} /><circle cy="-34" r="13" fill="#f7e6c6" /></L><g transform="translate(0 -34)">{children}</g></g>;
}
export const DropMark = () => <path d="M0-8q7 7 7 11a7 7 0 0 1-14 0q0-4 7-11Z" fill="#7cc3ea" stroke={INK.blue} strokeWidth="1.6" strokeLinejoin="round" />;
export const MoonMark = () => <path d="M3-8a8.5 8.5 0 1 0 5 11A7 7 0 0 1 3-8Z" fill="#c9b6f3" stroke={INK.lilac} strokeWidth="1.6" strokeLinejoin="round" />;

/** The napping place: a cloth shelter over a round rug. */
export function NapShelter() {
  return <g><L c={INK.wood}><path d="M-88 6v-74q3-4 6 0v74q-3 2-6 0ZM82 6v-74q3-4 6 0v74q-3 2-6 0Z" fill={WOOD_D} /></L>
    <L c={INK.cloth}>
      <path d="M-86-66C-60-100 60-100 86-66 60-50 44-58 30-46 14-58-14-58-30-46-44-58-60-50-86-66Z" fill="#e9defa" />
      <path d="M-86-66C-76-78-58-86-38-89-50-78-54-66-56-56-66-56-76-60-86-66ZM-14-92Q0-93 14-92 12-74 10-54 0-56-10-54-12-74-14-92ZM38-89C58-86 76-78 86-66 76-60 66-56 56-56 54-66 50-78 38-89Z" fill="#c9b6f3" stroke="none" />
      <path d="M-86-66C-60-100 60-100 86-66 60-50 44-58 30-46 14-58-14-58-30-46-44-58-60-50-86-66Z" fill="none" />
      <path d="M-86-66q-8 26 0 46 6-18 14-40ZM86-66q8 26 0 46-6-18-14-40Z" fill="#f6f0ff" /></L>
    <g transform="translate(0 -88)"><circle r="12.5" fill="#f7e6c6" stroke={INK.wood} strokeWidth="1.9" /><MoonMark /></g></g>;
}
export function StarLights({ w = 150 }: { w?: number }) {
  return <g><path d={`M-${w / 2} 0Q0 26 ${w / 2} 0`} fill="none" stroke={INK.cloth} strokeWidth="1.5" />
    {[-0.36, -0.18, 0, 0.18, 0.36].map((t, i) => <path key={t} transform={`translate(${t * w} ${13 * (1 - (2 * t) ** 2) + 5})`} d="M0-5l1.6 3.3 3.6.5-2.6 2.5.6 3.6L0 3.2-3.2 4.9l.600-3.6L-5.2-1.2l3.6-.500Z" fill={i % 2 ? "#ffd97a" : "#fff3c4"} stroke={INK.gold} strokeWidth="1.2" strokeLinejoin="round" />)}</g>;
}
