import { memo } from "react";
import { PILLAR_BY_ID, type PillarId } from "@/features/app/stats/pillars";
import { PillarCreature, type Mood } from "@/features/app/stats/PillarCreature";
import { Bowl, Dumbbell, Flower, INK, WateringCan } from "./art/props";
import { NeedIcon } from "./art/icons";
import { PET } from "./world";
import type { Need } from "./types";

/** What a pet is doing. Each has a matching [data-phase] animation in garden.css. */
export type Phase = "idle" | "held" | "going" | "eating" | "drinking" | "content" | "refusing" | "oops" | "greet" | "stretch" | "dormant" | "evolving" | "evolved";
/** Small idle moments. "own" is the pillar's hobby. */
export type Quirk = "hop" | "look" | "stretch" | "wave" | "own" | "yawn" | "sway";

/** Top of the drawing per form, in artwork units, so things float just above the head. */
const HEAD = [30, 38, 20, 12, 8];
export const headTop = (stage: number) => (105 - HEAD[stage]) * (PET.size / 120);

const MOOD: Partial<Record<Phase, Mood>> = {
  held: "surprised", eating: "eating", drinking: "eating", content: "happy", greet: "happy", evolved: "happy", dormant: "asleep", evolving: "surprised", stretch: "sleepy",
};

export const PetSprite = memo(function PetSprite({ pet, stage, phase, quirk, resting, asleep }: {
  pet: PillarId; stage: number; phase: Phase; quirk: Quirk | null; resting: Mood; asleep: boolean;
}) {
  const mood = MOOD[phase] ?? (asleep ? "asleep" : quirk === "hop" || quirk === "wave" || quirk === "own" ? "happy" : quirk === "yawn" ? "sleepy" : resting);
  const size = PET.size;
  return <span className="g-sprite" style={{ width: size, height: size, left: -size / 2, top: -size * PET.foot }}>
    <PillarCreature pillar={pet} stage={stage} size={size} mood={stage === 4 && quirk && phase === "idle" && !asleep ? "calm" : mood} bare />
    {phase === "eating" && <svg className="g-front" viewBox="-20 -20 40 26" width="40" height="26" aria-hidden="true"><Bowl /></svg>}
    {phase === "content" && <Hearts />}
    {phase === "greet" && <Hearts />}
    {phase === "drinking" && <svg className="g-front g-sips" viewBox="-22 -8 44 16" width="44" height="16" aria-hidden="true">
      <ellipse rx="18" ry="6" fill="none" stroke="#fff" strokeWidth="2" /><ellipse rx="10" ry="3.4" fill="none" stroke="#e8f8ff" strokeWidth="1.8" /></svg>}
    {phase === "dormant" && <LeafBlanket />}
    {phase === "evolved" && <Rays color={PILLAR_BY_ID[pet].color} />}
    {phase === "idle" && !asleep && quirk === "own" && <Hobby pet={pet} />}
  </span>;
});

function Hearts() {
  return <span className="g-hearts" aria-hidden="true">{[0, 1, 2].map((i) => <i key={i}><NeedIcon need="happiness" size={13} /></i>)}</span>;
}
function Rays({ color }: { color: string }) {
  return <svg className="g-rays" viewBox="-60 -60 120 120" width="120" height="120" aria-hidden="true">
    {Array.from({ length: 10 }, (_, i) => <path key={i} transform={`rotate(${i * 36})`} d={i % 2 ? "M0-40v-9" : "M0-42l2.5 6-2.5 6-2.5-6Z"} stroke={i % 2 ? color : "none"} fill={i % 2 ? "none" : "#ffd97a"} strokeWidth="3" strokeLinecap="round" />)}</svg>;
}
function LeafBlanket() {
  return <svg className="g-front" viewBox="-34 -22 68 26" width="68" height="26" aria-hidden="true"><g stroke={INK.leaf} strokeWidth="1.7" strokeLinejoin="round">
    {[[-22, -4, -20, "#a9d694"], [20, -4, 200, "#8cc27a"], [-9, -7, 10, "#8cc27a"], [10, -8, 170, "#c6df9d"], [0, -1, -5, "#a9d694"]].map(([x, y, a, c], i) => <path key={i} transform={`translate(${x} ${y}) rotate(${a})`} d="M-13 2Q-3-10 13-2 3 9-13 2ZM-13 2 7-1" fill={c as string} />)}</g></svg>;
}
function Hobby({ pet }: { pet: PillarId }) {
  return <svg className={`g-front g-hobby hobby-${pet}`} viewBox="-26 -30 52 38" width="52" height="38" aria-hidden="true">{({
    body: <Dumbbell />,
    mind: <g stroke={INK.lilac} strokeWidth="1.9" strokeLinejoin="round"><path d="M-17-13q9-6 17 0 8-6 17 0v14q-9-6-17 0-8-6-17 0Z" fill="#fff8e6" /><path d="M0-13V1M-12-9h7M-12-5h7M5-9h7M5-5h7" fill="none" strokeWidth="1.3" /></g>,
    rest: null,
    craft: <g stroke={INK.wood} strokeWidth="1.9" strokeLinejoin="round"><path d="M9 3 13-14l4 1L13 4Z" fill="#cfa06b" /><path d="M5-20l16 4-2 7-16-4Z" fill="#c4bfc6" stroke={INK.stone} /></g>,
    heart: <g transform="translate(13 3) scale(1.15)"><Flower /></g>,
    grit: <g transform="translate(14 2) scale(.9) rotate(14)"><WateringCan /></g>,
  } as Record<PillarId, React.ReactNode>)[pet]}</svg>;
}

export const Bubble = memo(function Bubble({ need, top }: { need: Need | "happiness"; top: number }) {
  return <span className="g-bubble" style={{ bottom: top - 8 }} aria-hidden="true">
    <svg viewBox="0 0 38 38" width="38" height="38"><path d="M19 3c10 0 16 6 16 14s-6 14-16 14c-2 0-4 0-6-1-1 2-4 4-7 4 2-2 2-4 2-6-3-3-5-6-5-11C3 9 9 3 19 3Z" fill="#fffdf6" stroke="#6b6278" strokeWidth="1.7" strokeLinejoin="round" /></svg>
    <NeedIcon need={need} size={19} /></span>;
});
