"use client";

import dynamic from "next/dynamic";
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { PILLAR_BY_ID, PILLAR_INFO, type PillarId, type PillarState } from "@/features/app/stats/pillars";
import type { MyStats } from "@/features/app/types";
import type { Mood } from "@/features/app/stats/PillarCreature";
import { AppIcon, Overlay } from "@/features/app/ui";
import { finishGardenIntro } from "./actions";
import { Ground, LivingProps } from "./art/Scene";
import { HeartGauge, NeedIcon } from "./art/icons";
import { NEED_WORD, petName, restingMood, wants } from "./care";
import type { Motion } from "./motion";
import { Bubble, headTop, PetSprite, type Phase, type Quirk } from "./PetSprite";
import type { CareAction, Garden as GardenData, Need, PetCare } from "./types";
import { PET_IDS, useGarden } from "./useGarden";
import { fit, WORLD, ZONES, type Point, type ZoneId } from "./world";

// Left out of production builds altogether.
const DevPanel = process.env.NODE_ENV === "development" ? dynamic(() => import("./dev/DevPanel").then((m) => m.DevPanel)) : null;

export default function Garden({ leagueId, stats, onStats, initial, onGarden, onClose, localDemo }: {
  leagueId: string; stats: MyStats; onStats: (s: MyStats) => void; initial: GardenData | null; onGarden: (g: GardenData) => void;
  onClose: () => void; localDemo: boolean;
}) {
  const g = useGarden({ leagueId, stats, onStats, initial, onGarden });
  const stage = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const [size, setSize] = useState({ scale: 1, left: 0, top: 0, height: WORLD.height, scrolls: false });
  const [hidden, setHidden] = useState(false);
  const [showZones, setShowZones] = useState(false);

  // Fit the whole garden to the screen, whatever its shape.
  useLayoutEffect(() => {
    const el = stage.current!;
    const measure = () => {
      const { clientWidth: w, clientHeight: h } = el;
      const scale = fit(w, h);
      const tall = WORLD.height * scale;
      setSize({ scale, left: (w - WORLD.width * scale) / 2, top: Math.max(0, (h - tall) / 2), height: tall, scrolls: tall > h + 1 });
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  // The page underneath stays as it was, but can't be reached or scrolled.
  useEffect(() => {
    const behind = [...document.querySelectorAll<HTMLElement>("body > header, body > main, body > .skip-link")];
    behind.forEach((el) => { el.inert = true; });
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    back.current?.focus({ preventScroll: true });
    const vis = () => setHidden(document.visibilityState !== "visible");
    document.addEventListener("visibilitychange", vis);
    return () => { behind.forEach((el) => { el.inert = false; }); document.body.style.overflow = overflow; document.removeEventListener("visibilitychange", vis); };
  }, []);

  const { selected, setSelected } = g;
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { if (selected) setSelected(null); else onClose(); } };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [selected, setSelected, onClose]);

  const toWorld = useCallback((x: number, y: number): Point => {
    const r = world.current!.getBoundingClientRect();
    const s = r.width / WORLD.width;
    return { x: (x - r.left) / s, y: (y - r.top) / s };
  }, []);
  const { carry: move, drop, lift: pickUp, introDone, setIntroDone } = g;
  const finishIntro = useCallback(() => { setIntroDone(true); setShowZones(false); void finishGardenIntro().catch(() => {}); }, [setIntroDone]);
  // When the garden is taller than the screen, carrying a pet to an edge scrolls.
  const carry = useCallback((id: PillarId, at: Point) => {
    const el = stage.current!, r = world.current!.getBoundingClientRect(), view = el.getBoundingClientRect();
    const y = r.top + at.y * (r.width / WORLD.width);
    if (el.scrollHeight > el.clientHeight + 1) el.scrollTop += y > view.bottom - 56 ? 9 : y < view.top + 56 ? -9 : 0;
    move(id, at);
  }, [move]);
  // Picking someone up is the whole lesson, so the introduction steps aside.
  const lift = useCallback((id: PillarId, at: Point) => { const ok = pickUp(id, at); if (ok && !introDone) finishIntro(); return ok; }, [finishIntro, introDone, pickUp]);
  const tap = useCallback((id: PillarId) => setSelected((s) => s === id ? null : id), [setSelected]);

  const hatched = g.states.filter((s) => s.stage > 0);
  const all = g.care && hatched.length ? Math.round(hatched.reduce((n, s) => n + g.current(s.pillar.id)!.happiness, 0) / hatched.length) : null;
  const zone = g.over?.target?.kind === "zone" ? g.over.target.zone : null;

  return <Overlay><div className={`garden ${hidden ? "paused" : ""}`} role="dialog" aria-modal="true" aria-label="My Garden">
    <div ref={stage} className={`g-stage ${size.scrolls ? "scrolls" : ""}`} onClick={(e) => { if (!(e.target as HTMLElement).closest(".g-pet")) setSelected(null); }}>
      <div className="g-extent" style={{ height: size.height }}>
        <div ref={world} className="g-world" style={{ width: WORLD.width, height: WORLD.height, transform: `translate(${size.left}px, ${size.top}px) scale(${size.scale})` }}>
          <Ground />
          <LivingProps />
          <Places show={!!g.over || showZones} over={zone} />
          <div className={g.ready || g.care ? "g-pets" : "g-pets waiting"}>
            {PET_IDS.map((id) => {
              const care = g.current(id);
              const stageNow = g.showing[id] ?? g.byId[id].stage;
              const asleep = stageNow > 0 && care?.activity === "sleeping";
              const [at, scale] = g.base(id);
              return <PetOnMap key={id} id={id} stage={stageNow} phase={g.phases[id]} quirk={g.quirks[id]} motion={g.motion} startX={at.x} startY={at.y} startScale={scale}
                resting={care ? restingMood(care) : "calm"} asleep={asleep} selected={selected === id} mate={g.over?.target?.kind === "pet" && g.over.target.pet === id}
                need={care && stageNow > 0 && g.care ? wants(care, g.care.balance) : null}
                food={Math.round(care?.food ?? 0)} water={Math.round(care?.water ?? 0)} energy={Math.round(care?.energy ?? 0)} happiness={Math.round(care?.happiness ?? 0)}
                known={!!care} toWorld={toWorld} onTap={tap} lift={lift} carry={carry} drop={drop} />;
            })}
          </div>
        </div>
      </div>
    </div>

    <header className="g-top">
      <button ref={back} type="button" className="g-round" onClick={onClose} aria-label="Back to Tasks"><AppIcon name="back" size={21} /></button>
      <h1 className="g-title">My Garden{all !== null && <span className="g-all" aria-label={`Overall happiness ${all}%`}><HeartGauge value={all} size={18} />{all}%</span>}</h1>
      {DevPanel && localDemo ? <DevPanel selected={selected} onChanged={g.visit} /> : <span className="g-round ghost" aria-hidden="true" />}
    </header>

    {selected && !g.over && <PetPanel state={g.byId[selected]} care={g.current(selected)} phase={g.phases[selected]} full={g.care?.balance.full_at ?? 90}
      dock={g.base(selected)[0].y > 400 ? "top" : "bottom"} onClose={() => setSelected(null)}
      onCare={(a) => { const id = selected; setSelected(null); if (!introDone) finishIntro(); void g.look(id, a); }} />}
    {!introDone && g.ready && !selected && !g.over && <Intro eggs={hatched.length === 0} onPlaces={setShowZones} onDone={finishIntro} />}

    <div className="g-notes" aria-live="polite">
      {g.note && <p key={g.note.id} className={`g-note ${g.note.tone}`} role={g.note.tone === "bad" ? "alert" : undefined}>{g.note.text}</p>}
      {g.problem && <div className="g-note bad" role="alert"><span>{g.problem}</span><button type="button" onClick={() => void g.visit()}>Try again</button></div>}
    </div>
  </div></Overlay>;
}

/** The three shared places light up while a pet is in the air. */
const Places = memo(function Places({ show, over }: { show: boolean; over: ZoneId | null }) {
  return <svg className={`g-places ${show ? "show" : ""}`} viewBox={`0 0 ${WORLD.width} ${WORLD.height}`} width={WORLD.width} height={WORLD.height} aria-hidden="true">
    {Object.values(ZONES).map((z) => <g key={z.id} data-zone={z.id} className={over === z.id ? "on" : ""}>
      <ellipse cx={z.center.x} cy={z.center.y + (z.id === "nap" ? 18 : 10)} rx={z.rx - 2} ry={z.ry - 4} />
    </g>)}
  </svg>;
});

const PetOnMap = memo(function PetOnMap(p: {
  id: PillarId; stage: number; phase: Phase; quirk: Quirk | null; motion: Motion<PillarId>; startX: number; startY: number; startScale: number;
  resting: Mood; asleep: boolean; selected: boolean; mate: boolean; need: Need | null; known: boolean;
  food: number; water: number; energy: number; happiness: number;
  toWorld: (x: number, y: number) => Point; onTap: (id: PillarId) => void;
  lift: (id: PillarId, at: Point) => boolean; carry: (id: PillarId, at: Point) => void; drop: (id: PillarId, at: Point | null) => void;
}) {
  const { id, stage, phase, asleep, motion, toWorld, lift, carry, drop } = p;
  const el = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLSpanElement>(null);
  const press = useRef<{ pointer: number; x: number; y: number; dragging: boolean } | null>(null);
  const dragged = useRef(false);
  const start = useRef({ x: p.startX, y: p.startY, s: p.startScale });
  useLayoutEffect(() => { motion.add(id, el.current!, body.current!, start.current, start.current.s); }, [id, motion]);

  // A lost touch (call, app switch, rotation, second finger) is not a drop.
  const cancel = useCallback(() => {
    const was = press.current; press.current = null;
    if (was?.dragging) drop(id, null);
  }, [drop, id]);
  useEffect(() => {
    const stop = () => { if (document.visibilityState !== "visible") cancel(); };
    window.addEventListener("blur", cancel); window.addEventListener("orientationchange", cancel); document.addEventListener("visibilitychange", stop);
    return () => { window.removeEventListener("blur", cancel); window.removeEventListener("orientationchange", cancel); document.removeEventListener("visibilitychange", stop); };
  }, [cancel]);

  // Blink now and then, each pet in its own time. A class flip, not a render.
  useEffect(() => {
    if (stage === 0 || asleep || motion.reduced) return;
    let t: ReturnType<typeof setTimeout>;
    const blink = () => {
      if (document.visibilityState === "visible") { el.current?.classList.add("blink"); setTimeout(() => el.current?.classList.remove("blink"), 130); }
      t = setTimeout(blink, 2200 + Math.random() * 4200);
    };
    t = setTimeout(blink, 600 + Math.random() * 3600);
    return () => clearTimeout(t);
  }, [stage, asleep, motion]);

  const egg = stage === 0;
  const name = petName(id, stage), pillar = PILLAR_BY_ID[id].name;
  const top = headTop(stage);
  const label = egg ? `${name}, ${pillar} egg` : `${name}, ${pillar} pet, ${asleep ? "asleep" : p.need ? NEED_WORD[p.need] : "comfortable"}, happiness ${p.happiness}%`;
  return <div ref={el} className="g-pet" data-pet={id} data-stage={stage} data-phase={phase} data-quirk={p.quirk ?? undefined}
    data-asleep={asleep || undefined} data-selected={p.selected || undefined} data-mate={p.mate || undefined}>
    <span className="g-shadow" />
    {p.selected && <span className="g-ring" />}
    <span ref={body} className="g-lift">
      <span className="g-anim" style={{ animationDelay: `${-(id.charCodeAt(0) % 7) * 0.53}s` }}>
        <PetSprite pet={id} stage={stage} phase={phase} quirk={p.quirk} resting={p.resting} asleep={asleep} />
      </span>
      <button type="button" className="g-hit" aria-label={label} aria-pressed={p.selected} style={{ height: top + 10 }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          if (press.current) return;
          dragged.current = false;
          press.current = { pointer: e.pointerId, x: e.clientX, y: e.clientY, dragging: false };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const at = press.current;
          if (!at || at.pointer !== e.pointerId) return;
          if (!at.dragging) {
            if (Math.hypot(e.clientX - at.x, e.clientY - at.y) < 7) return;
            dragged.current = true;
            if (!lift(id, toWorld(e.clientX, e.clientY))) { press.current = null; return; }
            at.dragging = true;
          }
          carry(id, toWorld(e.clientX, e.clientY));
        }}
        onPointerUp={(e) => {
          const at = press.current;
          if (!at || at.pointer !== e.pointerId) return;
          press.current = null;
          if (at.dragging) drop(id, toWorld(e.clientX, e.clientY));
        }}
        onPointerCancel={cancel} onLostPointerCapture={cancel}
        onContextMenu={(e) => e.preventDefault()}
        onClick={() => { if (dragged.current) { dragged.current = false; return; } p.onTap(id); }} />
      {!egg && p.known && phase !== "held" && phase !== "evolving" && <>
        {p.selected ? <span className="g-hud open" style={{ bottom: top + 3 }} aria-hidden="true">
          {(["food", "water", "energy", "happiness"] as const).map((n) => <i key={n} className={`m-${n}`}><b style={{ transform: `scaleY(${Math.max(0.04, p[n] / 100)})` }} /></i>)}
        </span>
          : asleep ? <span className="g-zzz" style={{ bottom: top - 6 }} aria-hidden="true"><i>z</i><i>z</i></span>
            : phase === "idle" && <span className="g-hud" style={{ bottom: top + 2 }} aria-hidden="true"><HeartGauge value={p.happiness} size={15} /></span>}
        {phase === "idle" && !p.selected && !asleep && (p.need ? <Bubble need={p.need} top={top} /> : p.quirk === "wave" ? <Bubble need="happiness" top={top} /> : null)}
      </>}
    </span>
  </div>;
});

const METERS: { key: Need | "happiness"; label: string }[] = [
  { key: "food", label: "Food" }, { key: "water", label: "Water" }, { key: "energy", label: "Energy" }, { key: "happiness", label: "Happiness" },
];
const DOING: Partial<Record<Phase, string>> = { eating: "Eating", drinking: "Having a drink", going: "Out for a walk", content: "Feeling good", greet: "Saying hello", stretch: "Waking up", dormant: "Curled up", refusing: "Saying no thanks" };

function PetPanel({ state, care, phase, full, dock, onClose, onCare }: {
  state: PillarState; care: PetCare | null; phase: Phase; full: number; dock: "top" | "bottom"; onClose: () => void; onCare: (a: CareAction) => void;
}) {
  const p = state.pillar;
  const egg = state.stage === 0;
  const info = PILLAR_INFO[p.id];
  const next = state.next === null ? null : p.stages[state.stage + 1];
  const left = state.next === null ? 0 : state.next - state.points;
  const asleep = care?.activity === "sleeping";
  const doing = asleep ? "Asleep" : DOING[phase] ?? (care && care.energy < 25 ? "Taking it slow" : "Relaxing at home");
  return <section className={`g-panel ${dock}`} aria-label={`${p.stages[state.stage]} details`} style={{ ["--p" as string]: p.color, ["--pl" as string]: p.light, ["--pd" as string]: p.deep }}>
    <div className="g-panel-head">
      <div className="min-w-0"><h2>{p.stages[state.stage]}</h2>
        <p>{p.name} · {egg ? "Egg" : `Form ${state.stage + 1} of 5 · Lv ${state.stage + 1}`}{!egg && care && ` · ${doing}`}</p></div>
      <button type="button" className="g-x" onClick={onClose} aria-label="Close"><AppIcon name="close" size={16} /></button>
    </div>
    <div className="g-grow"><span className="g-bar" role="progressbar" aria-label={egg ? "Progress to hatching" : "Progress to next form"} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(state.progress * 100)}>
      <i style={{ transform: `scaleX(${state.progress})` }} /></span>
      <small>{next === null ? "Final form reached" : egg ? `${left} more to hatch` : `${left} more to ${next}`}</small></div>
    {egg ? <div className="g-egg"><p>{info.counts} {info.scoring}</p><ul>{info.examples.slice(0, 3).map((x) => <li key={x}>{x}</li>)}</ul></div>
      : care ? <>
        <dl className="g-meters">{METERS.map((m) => { const v = Math.round(care[m.key]); return <div key={m.key} className={`m-${m.key}`}>
          <dt><NeedIcon need={m.key} size={18} /><span>{m.label}</span></dt><dd><span className="g-bar"><i style={{ transform: `scaleX(${v / 100})` }} /></span><b>{v}</b></dd></div>; })}</dl>
        <div className="g-acts">
          <button type="button" onClick={() => onCare("feed")} data-full={care.food >= full || undefined}><NeedIcon need="food" size={20} />Feed</button>
          <button type="button" onClick={() => onCare("drink")} data-full={care.water >= full || undefined}><NeedIcon need="water" size={20} />Drink</button>
          {asleep ? <button type="button" onClick={() => onCare("wake")}><NeedIcon need="energy" size={20} />Wake up</button>
            : <button type="button" onClick={() => onCare("sleep")} data-full={care.energy >= full || undefined}><NeedIcon need="energy" size={20} />Sleep</button>}
        </div>
      </> : null}
  </section>;
}

function Intro({ eggs, onPlaces, onDone }: { eggs: boolean; onPlaces: (show: boolean) => void; onDone: () => void }) {
  const [step, setStep] = useState(0);
  const steps = [
    { title: "Welcome to your garden", text: <>These are your six pets. They grow when you do real things: every check-in feeds a pillar, just like your hexagon.{eggs && " Yours are still eggs, so tap one to see what helps it hatch."}</> },
    { title: "Pick someone up", text: <ul className="g-how"><li><NeedIcon need="food" size={22} />Carry them to the kitchen to eat</li><li><NeedIcon need="water" size={22} />To the pond for a drink</li><li><NeedIcon need="energy" size={22} />To the cushions for a nap</li></ul> },
    { title: "Small visits are plenty", text: <>Looked-after pets get happier. Tap one to see how it&apos;s doing. Away for a while? They&apos;ll nap until you&apos;re back.</> },
  ];
  const last = step === steps.length - 1;
  const go = (n: number) => { setStep(n); onPlaces(n === 1); };
  return <section className={`g-intro ${step === 1 ? "middle" : ""}`} aria-labelledby="g-intro-title">
    <h2 id="g-intro-title">{steps[step].title}</h2>
    <div className="g-intro-text">{steps[step].text}</div>
    <div className="g-intro-foot"><span className="g-dots" aria-hidden="true">{steps.map((_, i) => <i key={i} className={i === step ? "on" : ""} />)}</span>
      {!last && <button type="button" className="text-btn" onClick={onDone}>Skip</button>}
      <button type="button" className="btn-solid" onClick={() => last ? onDone() : go(step + 1)}>{last ? "Look around" : "Next"}</button></div>
  </section>;
}
