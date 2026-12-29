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

/**
 * Six-pillar radar. Each corner has the pillar's creature (opens its evolution)
 * and its name with an info marker (opens what counts toward it).
 */
export function Hexagon({ states, onPick, onInfo, label = "Pillars" }: {
  states: PillarState[]; onPick?: (i: number) => void; onInfo: (i: number) => void; label?: string;
}) {
  const shape = states.map((s, i) => point(i, s.radius).join(",")).join(" ");
  return <svg viewBox="0 -8 320 346" className="hexagon" role="group"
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
    {states.map((s, i) => { const [x, y] = point(i, s.radius); return <circle key={s.pillar.id} cx={x} cy={y} r="5" fill={s.pillar.color} stroke="var(--surface)" strokeWidth="2" />; })}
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
  </svg>;
}
