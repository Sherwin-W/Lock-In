"use client";

import { AppIcon, Sheet } from "../ui";
import { PILLAR_INFO, STAGE_AT, guessPillar, PILLARS, type PillarId, type PillarState } from "./pillars";
import { PillarCreature } from "./PillarCreature";
import type { MyStats } from "../types";

/** "What counts" for one pillar: plain examples, scoring, and the habits placed there. */
export function PillarInfoSheet({ state, habits, onClose, whose = "Your" }: {
  state: PillarState | null; habits: MyStats["habits"]; onClose: () => void; whose?: string;
}) {
  if (!state) return null;
  const p = state.pillar;
  const info = PILLAR_INFO[p.id];
  const habitPillar = p.id !== "heart" && p.id !== "grit";
  const here = habits.filter((h) => (h.pillar ?? guessPillar(h.label)) === p.id);
  return <Sheet open onClose={onClose} title={`What counts: ${p.name}`}>
    <div className="info-head" style={{ background: p.light, color: "#2b2533" }}>
      <PillarCreature pillar={p.id} stage={state.stage} size={64} />
      <div><strong style={{ color: p.deep }}>{info.counts}</strong><small>{info.scoring}</small></div>
    </div>
    <h3 className="sheet-sub">Tasks that grow it</h3>
    <ul className="chip-list">{info.examples.map((e) => <li key={e} style={{ borderColor: p.color }}>{e}</li>)}</ul>
    {habitPillar && <>
      <h3 className="sheet-sub">{whose} habits here</h3>
      {here.length
        ? <ul className="feed-list">{here.map((h) => <li key={h.habit_id}><span>{h.label}</span><span className="muted-2">{h.total} check-ins</span></li>)}</ul>
        : <p className="small muted-2">None yet. Habits are placed by their name; tap the creature to move one here.</p>}
    </>}
    <p className="tiny muted-2 mt-3">New forms at {STAGE_AT.slice(1).join(", ")} points.</p>
  </Sheet>;
}

/** Legend of all six pillars, each with its info marker. */
export function PillarLegend({ states, onInfo }: { states: PillarState[]; onInfo: (i: number) => void }) {
  return <ul className="legend">{states.map((s, i) => <li key={s.pillar.id}>
    <button type="button" onClick={() => onInfo(i)} aria-label={`What counts toward ${s.pillar.name}`}>
      <span className="legend-dot" style={{ background: s.pillar.color }} />
      <span className="min-w-0 flex-1 text-left"><strong>{s.pillar.name}</strong><small>{PILLAR_INFO[s.pillar.id].counts}</small></span>
      <AppIcon name="info" size={16} />
    </button>
  </li>)}</ul>;
}

export const HABIT_PILLARS = PILLARS.filter((p) => p.id !== "heart" && p.id !== "grit") as { id: Exclude<PillarId, "heart" | "grit">; name: string }[];
