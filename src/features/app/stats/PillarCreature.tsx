import { PILLAR_BY_ID, type PillarId } from "./pillars";

/**
 * Original vector creatures, one species per pillar, five forms each:
 * 0 egg -> 1 baby -> 2 kid (species features) -> 3 teen (accessory, brows)
 * -> 4 legend (shades, aura). Drawn from simple shapes; no image assets.
 */
export function PillarCreature({ pillar, stage, size = 96, locked = false, title, mood, bare = false }: {
  pillar: PillarId; stage: number; size?: number; locked?: boolean; title?: string;
  /** Garden only: the expression. Left out, the creature wears its usual face. */
  mood?: Mood;
  /** Garden only: no halo behind the final form, and hidden from screen readers (its button is labelled). */
  bare?: boolean;
}) {
  const p = PILLAR_BY_ID[pillar];
  const s = Math.max(0, Math.min(4, stage));
  const ink = p.deep;
  const label = title ?? `${p.stages[s]}, ${p.name} form ${s + 1} of 5`;
  const r = [0, 24, 28, 31, 34][s];
  const cx = 60, cy = 72;
  const top = cy - r * 0.92;
  const sw = 2.6;

  return <svg viewBox="0 0 120 120" width={size} height={size} {...(bare ? { "aria-hidden": true } : { role: "img", "aria-label": label })}
    style={locked ? { filter: "grayscale(1) brightness(1.35)", opacity: 0.45 } : undefined} className="creature">
    {s === 4 && !bare && <g>
      <circle cx={cx} cy={cy - 6} r="54" fill={p.color} opacity=".16" />
      <circle cx={cx} cy={cy - 6} r="46" fill="none" stroke={p.color} strokeWidth="2" strokeDasharray="3 7" opacity=".7" />
    </g>}
    {s >= 3 && !bare && <g fill={p.color}>
      <Sparkle x={16} y={30} k={s === 4 ? 1.2 : 0.8} /><Sparkle x={102} y={22} k={s === 4 ? 1 : 0.7} />
      {s === 4 && <Sparkle x={104} y={92} k={0.8} />}
    </g>}

    {s === 0 ? <Egg p={p} /> : <g stroke={ink} strokeWidth={sw} strokeLinejoin="round" strokeLinecap="round">
      <Behind id={pillar} s={s} cx={cx} top={top} r={r} color={p.color} light={p.light} />
      {/* feet */}
      <ellipse cx={cx - r * 0.45} cy={cy + r * 0.86} rx={r * 0.22} ry={r * 0.12} fill={p.color} />
      <ellipse cx={cx + r * 0.45} cy={cy + r * 0.86} rx={r * 0.22} ry={r * 0.12} fill={p.color} />
      {/* body */}
      <path d={`M${cx - r} ${cy}c0-${r * 0.62} ${r * 0.42}-${r * 0.92} ${r}-${r * 0.92}s${r} ${r * 0.3} ${r} ${r * 0.92}c0 ${r * 0.55}-${r * 0.36} ${r * 0.86}-${r} ${r * 0.86}s-${r}-${r * 0.31}-${r}-${r * 0.86}Z`} fill={p.color} />
      <ellipse cx={cx} cy={cy + r * 0.3} rx={r * 0.58} ry={r * 0.46} fill={p.light} stroke="none" />
      <Front id={pillar} s={s} cx={cx} cy={cy} r={r} color={p.color} light={p.light} ink={ink} />
      <Face s={s} cx={cx} cy={cy - r * 0.18} r={r} ink={ink} mood={mood} />
    </g>}
  </svg>;
}

function Sparkle({ x, y, k }: { x: number; y: number; k: number }) {
  return <path transform={`translate(${x} ${y}) scale(${k})`} d="M0-7 2-2 7 0 2 2 0 7-2 2-7 0-2-2Z" />;
}

function Egg({ p }: { p: { color: string; light: string; deep: string } }) {
  return <g stroke={p.deep} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M60 30c15 0 26 22 26 40s-11 30-26 30-26-12-26-30 11-40 26-40Z" fill={p.light} />
    <g fill={p.color} stroke="none"><circle cx="48" cy="58" r="5" /><circle cx="72" cy="80" r="6" /><circle cx="70" cy="50" r="3.5" /><circle cx="46" cy="86" r="3" /></g>
    <path d="M44 44l5 4 4-5 5 5 4-5 4 4 5-4" fill="none" />
    <path d="M50 70q3 3 6 0M64 70q3 3 6 0" fill="none" />
  </g>;
}

export type Mood = "calm" | "happy" | "surprised" | "sleepy" | "asleep" | "eating";

function Face({ s, cx, cy, r, ink, mood }: { s: number; cx: number; cy: number; r: number; ink: string; mood?: Mood }) {
  const dx = r * 0.36;
  if (mood && (s < 4 || mood === "asleep" || mood === "surprised" || mood === "sleepy")) return <MoodFace s={s} cx={cx} cy={cy} r={r} ink={ink} mood={mood} />;
  if (s === 4) return <g>
    {/* shades */}
    <path d={`M${cx - dx - 9} ${cy - 5}h${dx * 2 + 18}l-2 8c-1 4-5 5-9 5h-4c-3 0-4-2-5-5h-2c-1 3-2 5-5 5h-4c-4 0-8-1-9-5Z`} fill={ink} />
    <path d={`M${cx - dx - 4} ${cy - 2}l5 0`} stroke="#fff" strokeWidth="2" opacity=".8" />
    <path d={`M${cx - 4} ${cy + r * 0.38}q6 3 10-3`} fill="none" />
  </g>;
  return <g>
    {s === 3 && <path d={`M${cx - dx - 6} ${cy - 9}l9 3M${cx + dx + 6} ${cy - 9}l-9 3`} fill="none" />}
    <circle cx={cx - dx} cy={cy} r={s === 1 ? 4.6 : 4.2} fill={ink} stroke="none" />
    <circle cx={cx + dx} cy={cy} r={s === 1 ? 4.6 : 4.2} fill={ink} stroke="none" />
    <circle cx={cx - dx + 1.5} cy={cy - 1.6} r="1.5" fill="#fff" stroke="none" />
    <circle cx={cx + dx + 1.5} cy={cy - 1.6} r="1.5" fill="#fff" stroke="none" />
    <ellipse cx={cx - dx - 5} cy={cy + 7} rx="4.5" ry="2.4" fill="#ff9aa2" opacity=".55" stroke="none" />
    <ellipse cx={cx + dx + 5} cy={cy + 7} rx="4.5" ry="2.4" fill="#ff9aa2" opacity=".55" stroke="none" />
    <path d={`M${cx - 4} ${cy + 6}q4 4 8 0`} fill="none" />
  </g>;
}

/** The same face, able to blink, sleep, smile and gasp. Legends push their shades up to do it. */
function MoodFace({ s, cx, cy, r, ink, mood }: { s: number; cx: number; cy: number; r: number; ink: string; mood: Mood }) {
  const dx = r * 0.36;
  const eyes = [cx - dx, cx + dx];
  const eye = s === 1 ? 4.6 : 4.2;
  return <g>
    {s === 4 && <g transform={`translate(0 ${-r * 0.42}) rotate(-4 ${cx} ${cy})`}>
      <path d={`M${cx - dx - 9} ${cy - 5}h${dx * 2 + 18}l-2 8c-1 4-5 5-9 5h-4c-3 0-4-2-5-5h-2c-1 3-2 5-5 5h-4c-4 0-8-1-9-5Z`} fill={ink} />
      <path d={`M${cx - dx - 4} ${cy - 2}l5 0`} stroke="#fff" strokeWidth="2" opacity=".8" />
    </g>}
    {s === 3 && mood !== "asleep" && (mood === "surprised" || mood === "happy"
      ? <path d={`M${cx - dx - 5} ${cy - 10}q4-3 8-1M${cx + dx + 5} ${cy - 10}q-4-3-8-1`} fill="none" />
      : <path d={`M${cx - dx - 6} ${cy - 9}l9 3M${cx + dx + 6} ${cy - 9}l-9 3`} fill="none" />)}
    <g className="eyes">{eyes.map((x) => mood === "asleep"
      ? <path key={x} d={`M${x - 4.5} ${cy}q4.5 4.5 9 0`} fill="none" />
      : mood === "happy" || mood === "eating"
        ? <path key={x} d={`M${x - 4.5} ${cy + 1.5}q4.5-6.5 9 0`} fill="none" />
        : <g key={x} stroke="none">
          <circle cx={x} cy={cy} r={mood === "surprised" ? eye + 1.3 : eye} fill={ink} />
          <circle cx={x + 1.5} cy={cy - 1.6} r={mood === "surprised" ? 2.2 : 1.5} fill="#fff" />
          {mood === "sleepy" && <path d={`M${x - 5} ${cy - 1.6}h10`} stroke={ink} strokeWidth="2.6" />}
        </g>)}</g>
    <ellipse cx={cx - dx - 5} cy={cy + 7} rx="4.5" ry="2.4" fill="#ff9aa2" opacity={mood === "happy" ? 0.85 : 0.55} stroke="none" />
    <ellipse cx={cx + dx + 5} cy={cy + 7} rx="4.5" ry="2.4" fill="#ff9aa2" opacity={mood === "happy" ? 0.85 : 0.55} stroke="none" />
    {mood === "surprised" ? <ellipse cx={cx} cy={cy + 9} rx="2.8" ry="3.6" fill={ink} stroke="none" />
      : mood === "happy" ? <path d={`M${cx - 5} ${cy + 5.5}h10q-1 6.5-5 6.5t-5-6.5Z`} fill={ink} strokeWidth="1.6" />
      : mood === "eating" ? <ellipse className="munch" cx={cx} cy={cy + 8} rx="4" ry="3.2" fill={ink} stroke="none" />
      : mood === "asleep" ? <path d={`M${cx - 2.5} ${cy + 8}q2.5 2 5 0`} fill="none" />
      : <path d={`M${cx - 4} ${cy + 6}q4 4 8 0`} fill="none" />}
  </g>;
}

type Part = { id: PillarId; s: number; cx: number; r: number; color: string; light: string };

/** Features drawn behind the body: ears, tufts, flames, wings, leaves, antenna. */
function Behind({ id, s, cx, top, r, color, light }: Part & { top: number }) {
  switch (id) {
    case "body": return <g fill={color}>
      {s === 4 && <path d={`M${cx - r + 2} ${top + r * 0.9}c-22-6-30-22-28-34 8 8 14 10 22 10-6-6-6-14-2-20 6 10 12 14 20 18Z M${cx + r - 2} ${top + r * 0.9}c22-6 30-22 28-34-8 8-14 10-22 10 6-6 6-14 2-20-6 10-12 14-20 18Z`} fill={light} />}
      <path d={s === 1
        ? `M${cx - 6} ${top + 4}c-2-8 4-14 6-18 2 6 8 10 6 18Z`
        : `M${cx - 14} ${top + 6}c-4-10 2-16 6-20 0 6 2 8 4 9 0-9 4-16 4-22 4 6 10 14 8 22 2-1 4-4 4-8 4 6 4 14 0 19Z`} />
      {s >= 2 && <path d={`M${cx - 7} ${top + 2}c0-6 3-9 5-12 1 5 5 7 4 12Z`} fill="#ffd166" />}
    </g>;
    case "mind": return <g fill={color}>
      <path d={`M${cx - r * 0.75} ${top + r * 0.35}l-${s >= 2 ? 8 : 3}-${s >= 2 ? 16 : 8} 16 8ZM${cx + r * 0.75} ${top + r * 0.35}l${s >= 2 ? 8 : 3}-${s >= 2 ? 16 : 8}-16 8Z`} />
      {s === 4 && <g>
        <path d={`M${cx - 22} ${top + 6}l22-34 22 34Z`} fill="#5b46b2" />
        <path d={`M${cx} ${top - 18}l2 4 4 1-3 3 1 4-4-2-4 2 1-4-3-3 4-1Z`} fill="#ffd166" stroke="none" />
      </g>}
    </g>;
    case "rest": return <g fill={light}>
      <circle cx={cx - r} cy={top + r * 1.2} r={r * 0.32} /><circle cx={cx + r} cy={top + r * 1.2} r={r * 0.32} />
      {s >= 2 && <><circle cx={cx - r * 0.6} cy={top + r * 0.2} r={r * 0.3} /><circle cx={cx + r * 0.6} cy={top + r * 0.2} r={r * 0.3} /></>}
      {s >= 3 && <path d={`M${cx + 4} ${top - 22}a12 12 0 1 0 10 18a10 10 0 0 1-10-18Z`} fill="#ffd166" />}
      {s === 4 && <g fill="#ffd166" stroke="none"><Sparkle x={cx - 26} y={top - 8} k={0.7} /><Sparkle x={cx + 30} y={top - 2} k={0.6} /></g>}
    </g>;
    case "craft": return <g>
      <path d={`M${cx} ${top}v-${s >= 2 ? 14 : 9}`} fill="none" />
      <circle cx={cx} cy={top - (s >= 2 ? 17 : 12)} r={s >= 2 ? 5 : 4} fill="#ffd166" />
      {s >= 2 && <><rect x={cx - r - 6} y={top + r * 0.6} width="9" height="14" rx="3" fill={color} /><rect x={cx + r - 3} y={top + r * 0.6} width="9" height="14" rx="3" fill={color} /></>}
      {s === 4 && <><path d={`M${cx - r - 8} ${top + r * 1.3}l12-10 4 16Z`} fill="#8a5f00" /><path d={`M${cx + r + 8} ${top + r * 1.3}l-12-10-4 16Z`} fill="#8a5f00" /></>}
    </g>;
    case "heart": return <g fill={color}>
      <ellipse cx={cx - r * 0.42} cy={top - (s >= 2 ? 12 : 4)} rx="6.5" ry={s >= 2 ? 17 : 9} transform={`rotate(-12 ${cx - r * 0.42} ${top})`} />
      <ellipse cx={cx + r * 0.42} cy={top - (s >= 2 ? 12 : 4)} rx="6.5" ry={s >= 2 ? 17 : 9} transform={`rotate(12 ${cx + r * 0.42} ${top})`} />
      {s === 4 && <path d={`M${cx - 14} ${top + 2}l-2-14 8 6 8-12 8 12 8-6-2 14Z`} fill="#ffd166" />}
    </g>;
    case "grit": return <g>
      <path d={`M${cx} ${top + 2}v-${s >= 2 ? 12 : 8}`} fill="none" />
      <path d={`M${cx} ${top - 6}c-12 0-16-8-14-14 10 0 14 6 14 14Z`} fill={color} />
      {s >= 2 && <path d={`M${cx} ${top - 8}c12 0 16-8 14-14-10 0-14 6-14 14Z`} fill={light} />}
      {s >= 3 && <path d={`M${cx - 22} ${top + 8}c-10-4-10-14-6-18 8 2 10 10 6 18ZM${cx + 22} ${top + 8}c10-4 10-14 6-18-8 2-10 10-6 18Z`} fill={color} />}
      {s === 4 && <g fill="#ffd166"><circle cx={cx - 14} cy={top - 18} r="4" /><circle cx={cx + 16} cy={top - 20} r="4" /><circle cx={cx} cy={top - 26} r="4" /></g>}
    </g>;
  }
}

/** Features drawn on top of the body: badges, glasses, belly marks. */
function Front({ id, s, cx, cy, r, color, ink }: Part & { cy: number; ink: string }) {
  if (s < 2) return null;
  switch (id) {
    case "body": return s >= 3 ? <path d={`M${cx - r * 0.5} ${cy + r * 0.5}q${r * 0.5} ${r * 0.3} ${r} 0`} fill="none" stroke="#ffd166" strokeWidth="4" /> : null;
    case "mind": return <g>
      <path d={`M${cx - 8} ${cy + r * 0.5}l4 3 4-3 4 3 4-3`} fill="none" />
      {s === 3 && <g fill="none"><circle cx={cx - r * 0.36} cy={cy - r * 0.18} r="8" /><circle cx={cx + r * 0.36} cy={cy - r * 0.18} r="8" /><path d={`M${cx - r * 0.36 + 8} ${cy - r * 0.18}h${r * 0.72 - 16}`} /></g>}
    </g>;
    case "rest": return s >= 3 ? <g fill="#ffd166" stroke="none"><Sparkle x={cx - 7} y={cy + r * 0.42} k={0.55} /><Sparkle x={cx + 8} y={cy + r * 0.5} k={0.4} /></g> : null;
    case "craft": return s >= 3 ? <g transform={`translate(${cx} ${cy + r * 0.38})`}>
      <circle r="8" fill="#ffd166" /><circle r="3" fill={ink} stroke="none" />
      {[0, 60, 120, 180, 240, 300].map((a) => <rect key={a} x="-2" y="-11" width="4" height="4" fill="#ffd166" transform={`rotate(${a})`} />)}
    </g> : null;
    case "heart": return s >= 3 ? <path transform={`translate(${cx} ${cy + r * 0.36})`} d="M0 7C-8 1-10-3-8-6s6-3 8 1c2-4 6-4 8-1S8 1 0 7Z" fill="#ff5c8a" /> : null;
    case "grit": return s >= 3 ? <path transform={`translate(${cx} ${cy + r * 0.42})`} d="M0 6C-7 3-7-4 0-8 7-4 7 3 0 6Zm0 0v-11" fill={color} /> : null;
  }
}
