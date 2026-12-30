import { describe, expect, it, vi } from "vitest";
import { PILLARS, type PillarId } from "@/features/app/stats/pillars";
import { declines, gardenMood, project, restingMood, spirits, wants } from "./care";
import { Motion } from "./motion";
import type { Balance, Garden, PetCare } from "./types";
import { BEDS, HOMES, PET, ROAM, WORLD, ZONES, dropTarget, fit, freeSpot, zoneAt } from "./world";

const balance: Balance = { food_per_hour: 1.5, water_per_hour: 2, energy_per_hour: 3, sleep_per_hour: 60, full_at: 90, healthy_at: 40, low_at: 20, need_floor: 15 };
const pet = (over: Partial<PetCare> = {}): PetCare => ({ pet: "body", food: 80, water: 80, energy: 80, happiness: 70, activity: "awake", dormant: false, wakes_at: null, evolved_from: null, ...over });
const HOUR = 3600_000;

describe("what the meters show between answers", () => {
  it("drifts at the server's rates and stops at the floor", () => {
    expect(project(pet(), balance, 10 * HOUR)).toMatchObject({ food: 65, water: 60, energy: 50 });
    expect(project(pet(), balance, 500 * HOUR)).toMatchObject({ food: 15, water: 15, energy: 0 });
    expect(project(pet({ food: 9 }), balance, HOUR).food).toBe(9);
    expect(project(pet(), balance, -HOUR)).toMatchObject({ food: 80 });
  });
  it("fills energy while asleep and leaves the rest alone", () => {
    expect(project(pet({ activity: "sleeping", energy: 40 }), balance, HOUR / 2)).toMatchObject({ energy: 70, food: 80 });
    expect(project(pet({ activity: "sleeping", energy: 40 }), balance, 9 * HOUR).energy).toBe(100);
  });
});

describe("needs and moods", () => {
  it("asks for the most pressing thing only", () => {
    expect(wants(pet(), balance)).toBeNull();
    expect(wants(pet({ food: 30, water: 12 }), balance)).toBe("water");
    expect(wants(pet({ energy: 10, activity: "sleeping" }), balance)).toBeNull();
  });
  it("declines what it doesn't need", () => {
    expect(declines(pet({ food: 90 }), "feed", balance)).toBe(true);
    expect(declines(pet({ food: 89 }), "feed", balance)).toBe(false);
    expect(declines(pet({ water: 95 }), "drink", balance)).toBe(true);
    expect(declines(pet({ energy: 95 }), "sleep", balance)).toBe(true);
    expect(declines(pet(), "wake", balance)).toBe(true);
    expect(declines(pet({ activity: "sleeping" }), "wake", balance)).toBe(false);
  });
  it("happiness sets the mood", () => {
    expect([90, 60, 20].map(spirits)).toEqual(["high", "medium", "low"]);
    expect(restingMood(pet({ happiness: 20 }))).toBe("sleepy");
    expect(restingMood(pet({ activity: "sleeping" }))).toBe("asleep");
  });
  it("sums the garden up in one line", () => {
    const stages = Object.fromEntries(PILLARS.map((p) => [p.id, p.id === "craft" ? 0 : 2])) as Record<PillarId, number>;
    const garden = (over: (id: PillarId) => Partial<PetCare>): Garden => ({ now: "", balance, intro_done: true, pets: PILLARS.map((p) => pet({ pet: p.id, ...over(p.id) })) });
    expect(gardenMood(garden(() => ({ happiness: 90 })), stages)).toEqual({ text: "Everyone's happy", happiness: 90 });
    expect(gardenMood(garden((id) => id === "mind" ? { food: 10 } : {}), stages).text).toBe("Scholar is hungry");
    expect(gardenMood(garden((id) => id === "craft" ? { food: 1, happiness: 0 } : {}), stages)).toEqual({ text: "All calm in the garden", happiness: 70 });
    expect(gardenMood(garden(() => ({ dormant: true })), stages).text).toMatch(/curled up/);
    expect(gardenMood(null, stages)).toEqual({ text: "Come and say hello", happiness: null });
    expect(gardenMood(null, Object.fromEntries(PILLARS.map((p) => [p.id, 0])) as Record<PillarId, number>).text).toMatch(/eggs/);
  });
});

describe("the map", () => {
  it("tells places, pets and empty grass apart", () => {
    for (const z of Object.values(ZONES)) expect(zoneAt(z.center)).toBe(z.id);
    for (const h of Object.values(HOMES)) expect(zoneAt(h)).toBeNull();
    const others = [{ id: "heart" as const, at: HOMES.heart }];
    expect(dropTarget([ZONES.pond.center], others)).toEqual({ kind: "zone", zone: "pond" });
    expect(dropTarget([{ x: 200, y: 560 }], others)).toBeNull();
    expect(dropTarget([{ x: HOMES.heart.x + 10, y: HOMES.heart.y - 20 }], others)).toEqual({ kind: "pet", pet: "heart" });
    expect(dropTarget([{ x: -999, y: 9999 }], others)).toBeNull();
    // The finger can be just outside while the pet it carries is inside.
    expect(dropTarget([{ x: 200, y: 262 }, { x: 200, y: 228 }], [])).toEqual({ kind: "zone", zone: "nap" });
  });
  it("gives every sleeper a bed of their own, without overlaps", () => {
    expect(new Set(Object.values(BEDS)).size).toBe(6);
    const beds = ZONES.nap.spots, width = PET.size * 0.6 * ZONES.nap.petScale;
    for (let i = 0; i < 6; i++) for (let j = 0; j < i; j++) expect(Math.abs(beds[i].x - beds[j].x) >= width || Math.abs(beds[i].y - beds[j].y) >= 38).toBe(true);
  });
  it("hands out free spots and keeps everyone inside the garden", () => {
    expect(freeSpot("kitchen", [])).toBe(0);
    expect(freeSpot("kitchen", [0, 2])).toBe(1);
    expect(freeSpot("pond", [0, 1, 2, 3, 4, 5])).toBe(0);
    for (const p of [...Object.values(HOMES), ...Object.values(ZONES).flatMap((z) => z.spots)]) {
      expect(p.x).toBeGreaterThan(20); expect(p.x).toBeLessThan(WORLD.width - 20); expect(p.y).toBeLessThan(WORLD.height);
    }
    const homes = Object.values(HOMES);
    for (let i = 0; i < 6; i++) for (let j = 0; j < i; j++) expect(Math.hypot(homes[i].x - homes[j].x, homes[i].y - homes[j].y)).toBeGreaterThan(2 * ROAM.x + PET.size * 0.6);
  });
  it("shows the whole garden on phones, and scrolls rather than shrink too far", () => {
    for (const [w, h] of [[375, 812], [390, 844], [430, 932], [390, 664], [1280, 800]]) expect(fit(w, h) * WORLD.height).toBeLessThanOrEqual(h + 1);
    expect(fit(844, 390)).toBe(0.72);
  });
});

describe("movement", () => {
  const setup = (reduced = false) => {
    let now = 0; const queue: ((t: number) => void)[] = [];
    vi.stubGlobal("requestAnimationFrame", (f: (t: number) => void) => queue.push(f)); vi.stubGlobal("cancelAnimationFrame", () => { queue.length = 0; });
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const el = () => ({ style: {} }) as HTMLElement;
    const m = new Motion<"a">(reduced);
    m.add("a", el(), el(), { x: 100, y: 100 }, 1);
    const run = async (ms: number) => { for (const end = now + ms; now < end;) { now += 16; for (const f of queue.splice(0)) f(now); await Promise.resolve(); } };
    return { m, run, idle: () => queue.length === 0 };
  };
  it("walks there, then stops asking for frames", async () => {
    const { m, run, idle } = setup();
    const arrived = m.walk("a", { x: 200, y: 160 }, 0.8);
    await run(3000);
    expect(await arrived).toBe(true);
    expect(m.at("a")).toEqual({ x: 200, y: 160 });
    expect(idle()).toBe(true);
  });
  it("follows the finger exactly once grabbed", async () => {
    const { m, run } = setup();
    m.grab("a", { x: 110, y: 90 }); await run(600);
    m.drag("a", { x: 250, y: 300 }); await run(32);
    expect(m.at("a").x).toBeCloseTo(250, 0); expect(m.at("a").y).toBeCloseTo(300, 0);
  });
  it("being picked up interrupts a walk, and dropping always lands", async () => {
    const { m, run } = setup();
    const walk = m.walk("a", { x: 300, y: 300 }); await run(100);
    m.grab("a", { x: 120, y: 120 });
    expect(await walk).toBe(false);
    m.drag("a", { x: 180, y: 200 }); await run(50);
    const drop = m.drop("a", { x: 100, y: 100 }); await run(2500);
    expect(await drop).toBe(true);
    expect(m.at("a")).toEqual({ x: 100, y: 100 });
  });
  it("jumps straight there when motion is reduced", async () => {
    const { m } = setup(true);
    expect(await m.walk("a", { x: 5, y: 6 })).toBe(true);
    expect(m.at("a")).toEqual({ x: 5, y: 6 });
  });
});
