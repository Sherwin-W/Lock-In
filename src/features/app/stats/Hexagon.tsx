import { PillarCreature } from "./PillarCreature";
import type { PillarState } from "./pillars";

const C = 160;
const R = 96;
function point(i: number, k: number) {
  const a = (-90 + i * 60) * Math.PI / 180;
  return [C + Math.cos(a) * R * k, C + Math.sin(a) * R * k] as const;
}
const ring = (k: number) => Array.from({ length: 6 }, (_, i) => point(i, k).join(",")).join(" ");

/** Six-pillar radar; each vertex shows that pillar's creature. */
export function Hexagon({ states, onPick }: { states: PillarState[]; onPick: (i: number) => void }) {
  const shape = states.map((s, i) => point(i, s.radius).join(",")).join(" ");
  return <svg viewBox="0 -8 320 342" className="hexagon" role="group"
    aria-label={`Pillars: ${states.map((s) => `${s.pillar.name} form ${s.stage + 1}`).join(", ")}`}>
    <defs>
      <linearGradient id="hex-fill" x1="0" y1="0" x2="1" y2="1">
        {states.map((s, i) => <stop key={s.pillar.id} offset={`${(i / 5) * 100}%`} stopColor={s.pillar.color} />)}
      </linearGradient>
    </defs>
    {[1, 0.75, 0.5, 0.25].map((k) => <polygon key={k} points={ring(k)} className="hex-ring" />)}
    {states.map((s, i) => { const [x, y] = point(i, 1); return <line key={s.pillar.id} x1={C} y1={C} x2={x} y2={y} className="hex-axis" />; })}
    <polygon points={shape} fill="url(#hex-fill)" opacity=".38" />
    <polygon points={shape} fill="none" className="hex-shape" />
    {states.map((s, i) => { const [x, y] = point(i, s.radius); return <circle key={s.pillar.id} cx={x} cy={y} r="5" fill={s.pillar.color} stroke="var(--surface)" strokeWidth="2" />; })}
    {states.map((s, i) => {
      const [x, y] = point(i, 1.36);
      return <g key={s.pillar.id} transform={`translate(${x - 26} ${y - 30})`} className="hex-node" role="button" tabIndex={0}
        aria-label={`${s.pillar.name}: ${s.pillar.stages[s.stage]}`} onClick={() => onPick(i)}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(i); } }}>
        <circle cx="26" cy="26" r="25" fill={s.pillar.light} />
        <PillarCreature pillar={s.pillar.id} stage={s.stage} size={52} />
        <text x="26" y="62" textAnchor="middle" className="hex-label" fill={s.pillar.deep}>{s.pillar.name}</text>
      </g>;
    })}
  </svg>;
}
