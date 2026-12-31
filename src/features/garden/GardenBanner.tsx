"use client";

import { memo } from "react";
import type { PillarId, PillarState } from "@/features/app/stats/pillars";
import { AppIcon } from "@/features/app/ui";
import { At, Bush, Canopy, Fence, Flower, INK, Lily, PondWater, Trunk, Tuft } from "./art/props";
import { HeartGauge } from "./art/icons";
import { gardenMood, restingMood } from "./care";
import { PetSprite } from "./PetSprite";
import type { Garden } from "./types";

/** A little window onto the garden, on Tasks. Shows the same pets, forms and moods. */
export const GardenBanner = memo(function GardenBanner({ states, garden, onOpen }: { states: PillarState[]; garden: Garden | null; onOpen: () => void }) {
  const stages = Object.fromEntries(states.map((s) => [s.pillar.id, s.stage])) as Record<PillarId, number>;
  const { text, happiness } = gardenMood(garden, stages);
  // Furthest along first, then whoever is next to hatch.
  const [star, second, third] = [...states].sort((a, b) => b.stage - a.stage || b.progress - a.progress);
  const pet = (s: PillarState, x: number, y: number, scale: number, cls = "") => {
    const care = garden?.pets.find((p) => p.pet === s.pillar.id);
    const asleep = s.stage > 0 && (care?.activity === "sleeping" || !!care?.dormant);
    return <span key={s.pillar.id} className={`gb-pet ${cls} ${s.stage === 0 ? "egg" : ""}`} style={{ left: x, top: y, transform: `scale(${scale})` }}>
      <span className="g-shadow" /><span className="gb-anim"><PetSprite pet={s.pillar.id} stage={s.stage} phase="idle" quirk={null} asleep={asleep} resting={care ? restingMood(care) : "calm"} /></span></span>;
  };
  return <button type="button" className="garden-banner" onClick={onOpen} aria-label={`My Garden. ${text}${happiness === null ? "" : `. Happiness ${happiness}%`}. Open`}>
    <span className="gb-scene" aria-hidden="true">
      <svg viewBox="0 0 360 96" width="360" height="96"><rect x="-700" y="-20" width="1100" height="140" fill="#d6edf0" />
        <path d="M-700 44q90-30 210-8t230-12 200 6 130-16 160 4 200-4v110H-700Z" fill="#b9dcc9" /><path d="M-700 56q170-14 330-2t300-8 240 4 260-6v80H-700Z" fill="#c6df9d" />
        <path d="M-20 100c60-22 120-10 170-18s90-8 150 18Z" fill="#f0e0b6" stroke="#c9b078" strokeWidth="2" />
        {[-300, -248, -196, -144, -92, -40, 12, 64, 116, 168, 220].map((x) => <At key={x} x={x} y={62} s={0.72}><Fence n={5} /></At>)}
        <At x={330} y={64} s={0.92}><Trunk h={40} /><g transform="translate(0 0)"><Canopy kind="lilac" /></g></At>
        <At x={312} y={96} s={0.62}><PondWater /></At><At x={330} y={98} s={0.6}><Lily flower /></At>
        <At x={144} y={78} s={0.8}><Tuft /></At><At x={236} y={72} s={0.8}><Tuft /></At><At x={266} y={70} s={0.7}><Flower /></At><At x={276} y={73} s={0.6}><Flower c="#fff" /></At>
      </svg>
      {pet(third, 200, 74, 0.5, "peek")}
      <svg className="gb-bush" viewBox="-30 -30 60 36" width="60" height="36"><Bush berries="#ef7d6a" /></svg>
      {pet(second, 296, 74, 0.58)}
      {pet(star, 250, 90, 0.72)}
    </span>
    <span className="gb-sign"><strong>My Garden</strong><span className="gb-mood">{happiness !== null && <HeartGauge value={happiness} size={15} />}<span>{text}</span></span></span>
    <span className="gb-go" aria-hidden="true" style={{ color: INK.wood }}><AppIcon name="chevron" size={17} /></span>
  </button>;
});
