"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PILLARS, pillarStates, type PillarId, type PillarState } from "@/features/app/stats/pillars";
import type { MyStats } from "@/features/app/types";
import { careForPet, visitGarden } from "./actions";
import { declines, petName, project, spirits } from "./care";
import { Motion } from "./motion";
import type { Phase, Quirk } from "./PetSprite";
import type { Balance, CareAction, Garden, PetCare } from "./types";
import { BEDS, HOMES, ROAM, ZONES, dropTarget, freeSpot, type DropTarget, type Point, type ZoneId } from "./world";

export const PET_IDS = PILLARS.map((p) => p.id);
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const between = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
const map = <T,>(value: (id: PillarId) => T) => Object.fromEntries(PET_IDS.map((id) => [id, value(id)])) as Record<PillarId, T>;

type Care = { pets: Record<PillarId, PetCare>; balance: Balance; /** this device's clock when the numbers arrived */ at: number };
const toCare = (g: Garden): Care => ({ pets: Object.fromEntries(g.pets.map((p) => [p.pet, p])) as Care["pets"], balance: g.balance, at: Date.now() });

const ZONE_OF: Record<Exclude<CareAction, "wake">, ZoneId> = { feed: "kitchen", drink: "pond", sleep: "nap" };
const ACTION_OF: Record<ZoneId, Exclude<CareAction, "wake">> = { kitchen: "feed", pond: "drink", nap: "sleep" };

/**
 * Runs the garden: what each pet is doing, where it stands, and talking to the
 * server. The server decides every number; animations only show its answers.
 */
export function useGarden({ leagueId, stats, onStats, initial, onGarden }: {
  leagueId: string; stats: MyStats; onStats: (s: MyStats) => void; initial: Garden | null; onGarden: (g: Garden) => void;
}) {
  const states = useMemo(() => pillarStates(stats), [stats]);
  const byId = useMemo(() => Object.fromEntries(states.map((s) => [s.pillar.id, s])) as Record<PillarId, PillarState>, [states]);
  const [care, setCare] = useState<Care | null>(() => initial && toCare(initial));
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [introDone, setIntroDone] = useState(initial?.intro_done ?? true);
  const [phases, setPhases] = useState<Record<PillarId, Phase>>(() => map(() => "idle"));
  const [quirks, setQuirks] = useState<Record<PillarId, Quirk | null>>(() => map(() => null));
  /** A form still on screen while its evolution plays. */
  const [showing, setShowing] = useState<Partial<Record<PillarId, number>>>({});
  const [selected, setSelected] = useState<PillarId | null>(null);
  const [over, setOver] = useState<{ pet: PillarId; target: DropTarget } | null>(null);
  const [note, setNote] = useState<{ id: number; text: string; tone: "good" | "bad" } | null>(null);
  const [, setClock] = useState(0);

  const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [motion] = useState(() => new Motion<PillarId>(reduced));
  const live = useRef(true);
  const spots = useRef(new Map<PillarId, { zone: ZoneId; spot: number }>());
  // The newest values, for code that runs long after the render that started it.
  const now = useRef({ care, byId, phases });
  now.current = { care, byId, phases };
  /**
   * Pets in the middle of something that shouldn't be interrupted. Claimed at
   * once, before React renders. Pets that are only walking are not in here, so
   * they can always be picked up.
   */
  const busy = useRef(new Set<PillarId>());
  /** Waiting for the server about these; its answer is newer than any visit. */
  const caring = useRef(new Set<PillarId>());

  const phase = useCallback((id: PillarId, to: Phase) => { if (live.current) setPhases((p) => p[id] === to ? p : { ...p, [id]: to }); }, []);
  const say = useCallback((text: string, tone: "good" | "bad" = "good") => { if (live.current) setNote({ id: Date.now(), text, tone }); }, []);
  const current = useCallback((id: PillarId): PetCare | null => {
    const c = now.current.care;
    return c && project(c.pets[id], c.balance, Date.now() - c.at);
  }, []);
  const name = useCallback((id: PillarId) => petName(id, now.current.byId[id].stage), []);

  /** Where a pet belongs right now: its bed when asleep, otherwise home. */
  const base = useCallback((id: PillarId, asleep = now.current.care?.pets[id].activity === "sleeping"): [Point, number] =>
    asleep ? [ZONES.nap.spots[BEDS[id]], ZONES.nap.petScale] : [HOMES[id], 1], []);
  const release = useCallback((id: PillarId) => { busy.current.delete(id); spots.current.delete(id); phase(id, "idle"); }, [phase]);
  const goBack = useCallback(async (id: PillarId, how: "walk" | "drop" = "walk", asleep?: boolean) => {
    const [to, scale] = base(id, asleep);
    busy.current.delete(id); spots.current.delete(id);
    if (await motion[how](id, to, scale) && !busy.current.has(id)) phase(id, "idle");
  }, [base, motion, phase]);

  // Talking to the server --------------------------------------------------------
  const accept = useCallback((g: Garden) => {
    if (!live.current) return;
    const next = toCare(g);
    setCare((prev) => ({ ...next, pets: map((id) => prev && caring.current.has(id) ? prev.pets[id] : next.pets[id]) }));
    onGarden(g);
    if (g.stats) onStats({ ...g.stats, hexagon_public: stats.hexagon_public });
  }, [onGarden, onStats, stats.hexagon_public]);

  const celebrate = useCallback(async (g: Garden) => {
    const grown = g.pets.filter((p) => p.evolved_from !== null);
    const stage = Object.fromEntries(pillarStates(g.stats!).map((s) => [s.pillar.id, s.stage])) as Record<PillarId, number>;
    for (const p of grown) {
      const from = p.evolved_from!;
      if (!live.current || stage[p.pet] <= from) { setShowing(({ [p.pet]: _, ...rest }) => { void _; return rest; }); continue; }
      busy.current.add(p.pet);
      motion.place(p.pet, ...base(p.pet, false));
      await wait(600);
      phase(p.pet, "evolving");
      await wait(reduced ? 300 : 1500);
      setShowing(({ [p.pet]: _, ...rest }) => { void _; return rest; });
      phase(p.pet, "evolved");
      say(from === 0 ? `${petName(p.pet, 0)} hatched! Say hello to ${petName(p.pet, stage[p.pet])}.` : `${petName(p.pet, from)} grew into ${petName(p.pet, stage[p.pet])}!`);
      await wait(2000);
      await goBack(p.pet, "drop", p.activity === "sleeping");
    }
  }, [base, goBack, motion, phase, reduced, say]);

  const wakeUp = useCallback(async (id: PillarId) => {
    busy.current.add(id); phase(id, "stretch");
    await wait(reduced ? 50 : 1000);
    phase(id, "going");
    await goBack(id, "walk", false);
  }, [goBack, phase, reduced]);

  const visiting = useRef(false);
  const lastVisit = useRef(0);
  const visit = useCallback(async () => {
    if (visiting.current) return;
    visiting.current = true; lastVisit.current = Date.now();
    try {
      const was = now.current.care;
      const res = await visitGarden(leagueId);
      if (!live.current) return;
      if (!res.ok) { setProblem(res.error); return; }
      const g = res.data;
      setProblem(null); setIntroDone(g.intro_done);
      // Keep the old form on screen until its evolution plays.
      setShowing((s) => ({ ...s, ...Object.fromEntries(g.pets.filter((p) => p.evolved_from !== null).map((p) => [p.pet, p.evolved_from!])) }));
      accept(g);
      const dormant = g.pets.filter((p) => p.dormant).map((p) => p.pet);
      for (const p of g.pets) {
        if (busy.current.has(p.pet) || p.evolved_from !== null) continue;
        if (dormant.includes(p.pet)) { busy.current.add(p.pet); phase(p.pet, "dormant"); motion.place(p.pet, ...base(p.pet, false)); }
        else if (was?.pets[p.pet].activity === "sleeping" && p.activity === "awake" && ready) void wakeUp(p.pet);
        else { motion.place(p.pet, ...base(p.pet, p.activity === "sleeping")); phase(p.pet, "idle"); }
      }
      setReady(true);
      if (dormant.length) {
        say("They curled up while you were away. All rested, and happy to see you.");
        dormant.forEach((id, i) => setTimeout(() => { if (live.current) void wakeUp(id); }, (reduced ? 200 : 1800) + i * 260));
      }
      void celebrate(g);
    } catch {
      if (live.current) setProblem("Couldn't reach your garden. Check your connection and try again.");
    } finally { visiting.current = false; }
  }, [accept, base, celebrate, leagueId, motion, phase, ready, reduced, say, wakeUp]);
  const visitRef = useRef(visit);
  useEffect(() => { visitRef.current = visit; }, [visit]);

  useEffect(() => {
    live.current = true;
    void visitRef.current();
    // Coming back to the app: catch up, but not on every quick glance away.
    const back = () => { if (document.visibilityState === "visible" && Date.now() - lastVisit.current > 30_000) void visitRef.current(); };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("online", back);
    return () => { live.current = false; motion.stop(); document.removeEventListener("visibilitychange", back); window.removeEventListener("online", back); };
  }, [motion]);

  // Someone wakes up on their own: look once, exactly then. No polling.
  const nextWake = care ? Math.min(...Object.values(care.pets).map((p) => p.activity === "sleeping" && p.wakes_at ? (100 - p.energy) / care.balance.sleep_per_hour * 3600_000 + care.at : Infinity)) : Infinity;
  useEffect(() => {
    if (!Number.isFinite(nextWake)) return;
    const t = setTimeout(() => { if (document.visibilityState === "visible") void visitRef.current(); }, Math.max(1000, nextWake - Date.now() + 1500));
    return () => clearTimeout(t);
  }, [nextWake]);
  // Let the meters drift while someone is looking.
  useEffect(() => { const t = setInterval(() => { if (document.visibilityState === "visible") setClock((n) => n + 1); }, 20_000); return () => clearInterval(t); }, []);
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(null), 3800); return () => clearTimeout(t); }, [note]);

  // Looking after a pet ------------------------------------------------------------
  /** Shared by dragging and by the buttons, so both do exactly the same thing. */
  const look = useCallback(async (id: PillarId, action: CareAction, how: "walk" | "drop" = "walk") => {
    const before = current(id);
    if (!before || now.current.byId[id].stage === 0 || (busy.current.has(id) && how === "walk")) return;
    busy.current.add(id);
    const asleep = before.activity === "sleeping";
    const balance = now.current.care!.balance;
    if (action === "sleep" && asleep) { await goBack(id, how, true); return; }

    // The request leaves right away; the pet walks over meanwhile. One retry, same id.
    const actionId = crypto.randomUUID();
    caring.current.add(id);
    const no = declines(before, action, balance);
    if (no) caring.current.delete(id);
    const answer = no ? null
      : careForPet(leagueId, id, action, actionId).catch(() => careForPet(leagueId, id, action, actionId)).catch(() => ({ ok: false as const, error: "Couldn't connect, so nothing changed. Please try again." })).finally(() => caring.current.delete(id));
    const learn = (pet: PetCare) => { if (live.current) setCare((c) => c && { ...c, pets: { ...map((k) => project(c.pets[k], c.balance, Date.now() - c.at)), [id]: pet }, at: Date.now() }); };

    if (action === "wake") {
      const res = await answer;
      if (!res) return release(id);
      if (!res.ok) { say(res.error, "bad"); return release(id); }
      learn(res.data.pet);
      return wakeUp(id);
    }
    const zone = ZONES[ZONE_OF[action]];
    const spot = action === "sleep" ? BEDS[id] : freeSpot(zone.id, [...spots.current.values()].filter((s) => s.zone === zone.id).map((s) => s.spot));
    spots.current.set(id, { zone: zone.id, spot });
    phase(id, "going");
    if (!await motion[how](id, zone.spots[spot], zone.petScale)) return;

    const refuse = async () => {
      phase(id, "refusing");
      say(action === "sleep" ? `${name(id)} isn't tired yet.` : action === "feed" ? `${name(id)} is full. No thank you!` : `${name(id)} isn't thirsty.`);
      await wait(1100);
      phase(id, "going");
      await goBack(id, "walk", asleep);
    };
    if (!answer) return refuse();
    if (action !== "sleep") phase(id, action === "feed" ? "eating" : "drinking");
    const [res] = await Promise.all([answer, wait(action === "sleep" ? 0 : reduced ? 400 : 2100)]);
    if (!live.current) return;
    if (!res.ok) { say(res.error, "bad"); phase(id, "going"); await goBack(id, "walk", asleep); return; }
    learn(res.data.pet);
    if (res.data.result === "refused") return refuse();
    if (action === "sleep") { say(`Sweet dreams, ${name(id)}.`); return release(id); }
    phase(id, "content");
    say(action === "feed" ? `${name(id)} loved that.` : `Refreshing! ${name(id)} feels better.`);
    await wait(1100);
    phase(id, "going");
    await goBack(id, "walk", false);
  }, [current, goBack, leagueId, motion, name, phase, reduced, release, say, wakeUp]);

  /** Two pets meet. Just for fun: no numbers change. Phase 2 can branch here. */
  const greet = useCallback(async (id: PillarId, other: PillarId) => {
    const at = motion.at(other);
    const side = at.x > 200 ? -1 : 1;
    if (!await motion.drop(id, { x: at.x + side * 50, y: at.y + 4 }, 1)) return;
    const asleep = now.current.care?.pets[id].activity === "sleeping";
    const joins = !busy.current.has(other) && now.current.byId[other].stage > 0 && now.current.care?.pets[other].activity === "awake" && motion.still(other);
    if (joins) { busy.current.add(other); phase(other, "greet"); }
    phase(id, "greet");
    await wait(1300);
    if (joins) release(other);
    phase(id, "going");
    await goBack(id, "walk", asleep);
  }, [goBack, motion, phase, release]);

  // Dragging -------------------------------------------------------------------------
  const others = useCallback((id: PillarId) => PET_IDS.filter((o) => o !== id).map((o) => ({ id: o, at: motion.at(o) })), [motion]);
  /** The finger, then the middle of the pet it carries. */
  const probe = (finger: Point) => [finger, { x: finger.x, y: finger.y - 34 }];
  const lift = useCallback((id: PillarId, finger: Point) => {
    if (busy.current.has(id) || now.current.byId[id].stage === 0 || !now.current.care) return false;
    busy.current.add(id);
    setSelected(null); setQuirks((q) => ({ ...q, [id]: null })); phase(id, "held"); setOver({ pet: id, target: null });
    motion.grab(id, finger);
    return true;
  }, [motion, phase]);
  const carry = useCallback((id: PillarId, finger: Point) => {
    motion.drag(id, finger);
    const target = dropTarget(probe(finger), others(id));
    setOver((o) => o && JSON.stringify(o.target) === JSON.stringify(target) ? o : { pet: id, target });
  }, [motion, others]);
  const drop = useCallback((id: PillarId, finger: Point | null) => {
    setOver(null);
    // null: the system took the touch away. Go home, change nothing.
    const target = finger && dropTarget(probe(finger), others(id));
    if (target?.kind === "zone") return void look(id, ACTION_OF[target.zone], "drop");
    if (target?.kind === "pet") return void greet(id, target.pet);
    void (async () => {
      if (finger && !reduced) { phase(id, "oops"); await wait(420); }
      phase(id, "going");
      await goBack(id);
    })();
  }, [goBack, greet, look, others, phase, reduced]);

  // Little moments --------------------------------------------------------------------
  useEffect(() => {
    if (reduced) return;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => { timer = setTimeout(moment, between(1100, 2900)); };
    const moment = () => {
      const { care: c, byId: s } = now.current;
      if (document.visibilityState !== "visible" || !c) return next();
      const free = PET_IDS.filter((id) => !busy.current.has(id) && s[id].stage > 0 && c.pets[id].activity === "awake" && motion.still(id));
      if (free.length) {
        const id = pick(free);
        const mood = spirits(c.pets[id].happiness);
        const what = mood === "high" ? pick(["hop", "own", "own", "stroll", "stroll", "wave", "look"] as const)
          : mood === "medium" ? pick(["look", "own", "stroll", "sway", "stretch"] as const) : pick(["yawn", "look", "sway"] as const);
        if (what === "stroll") {
          phase(id, "going");
          const h = HOMES[id];
          void motion.walk(id, { x: h.x + between(-ROAM.x, ROAM.x), y: h.y + between(-ROAM.y, ROAM.y) }, 1).then((ok) => { if (ok && !busy.current.has(id)) phase(id, "idle"); });
        } else {
          setQuirks((q) => ({ ...q, [id]: what }));
          setTimeout(() => { if (live.current) setQuirks((q) => q[id] === what ? { ...q, [id]: null } : q); }, what === "own" ? 2600 : 1500);
        }
      }
      next();
    };
    next();
    return () => clearTimeout(timer);
  }, [motion, phase, reduced]);

  return {
    states, byId, care, ready, problem, introDone, setIntroDone, phases, quirks, showing, selected, setSelected, over, note, say, motion, base,
    current, look, lift, carry, drop, visit, busy, reduced,
  };
}
