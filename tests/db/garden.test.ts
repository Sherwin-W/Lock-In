import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { PILLARS, STAGE_AT, guessPillar, pillarStates, stageFor } from "../../src/features/app/stats/pillars";
import type { MyStats } from "../../src/features/app/types";
import type { CareResult, Garden, PetCare } from "../../src/features/garden/types";
import { addUser, as, createDb, rpc, setNow } from "./harness";

let db: PGlite;
let alex: string, sam: string, outsider: string, league: string, habits: string[];
const T0 = Date.parse("2026-12-30T12:00:00Z");
const at = (hours: number) => setNow(db, new Date(T0 + hours * 3600_000).toISOString());
const call = async <T>(uid: string | null, sql: string, params: unknown[] = []) =>
  Object.values(await rpc<Record<string, T>>(db, uid, sql, params))[0] as T;
const visit = (uid = alex) => call<Garden & { stats: MyStats }>(uid, "select public.visit_garden($1)", [league]);
const look = (uid = alex) => call<Garden>(uid, "select public.garden_state($1)", [league]);
const care = (pet: string, action: string, id: string = randomUUID(), uid = alex) =>
  call<CareResult>(uid, "select public.care_for_pet($1,$2,$3,$4)", [league, pet, action, id]);
const find = (g: Garden, pet: string) => g.pets.find((p) => p.pet === pet)!;
const setPet = (pet: string, values: Partial<Record<"food" | "water" | "energy" | "happiness", number>>, uid = alex) =>
  db.query(`update garden_pets set ${Object.entries(values).map(([k, v]) => `${k}=${v}`).join(",")} where user_id=$1 and pet=$2`, [uid, pet]);
/** `days` past check-ins of one habit, ending `ago` days before T0. */
const checkIns = (uid: string, habit: string, days: number, ago = 1) =>
  db.query("insert into checkins(league_id,user_id,habit_id,checkin_date) select $1,$2,$3, date '2026-12-30' - $5::int - i from generate_series(0,$4::int - 1) i",
    [league, uid, habit, days, ago]);

beforeAll(async () => {
  db = await createDb();
  await at(0);
  alex = await addUser(db, "a@example.com", "Alex");
  sam = await addUser(db, "s@example.com", "Sam");
  outsider = await addUser(db, "o@example.com", "Olly");
  league = await call<string>(alex, "select public.create_league('Crew','UTC',$1)", [["Gym", "Read"]]);
  const token = (await db.query<{ token: string }>("select token from league_invites")).rows[0].token;
  await rpc(db, sam, "select public.join_league($1)", [token]);
  habits = (await db.query<{ id: string }>("select id from league_habits order by position")).rows.map((r) => r.id);
});
afterAll(async () => { await db?.close(); });
beforeEach(async () => {
  await db.exec("delete from gardens; delete from checkins");
  await at(0);
  await checkIns(alex, habits[0], 12); // Body 12 points, Grit 12, Mind 0
});

describe("growth comes from the hexagon", () => {
  it("SQL and the hexagon agree on every pillar, label and threshold", async () => {
    const labels = ["Gym", "Work out", "10k steps", "Push-ups", "Pushups", "Wake up early", "Drink water", "In bed on time", "Less phone",
      "Read 10 pages", "Study", "Duolingo", "News", "Practise guitar", "practice piano", "Cook", "Bread baking", "Breathwork", "Nothing at all",
      "MOVE FOR 20 MINUTES", "Make something", "dewalk", "Arrest", "Climbing", "meditation", "Class", "Booking flights",
      "Text a friend", "Call mom", "Group walk", "Hang out with friends", "Volunteer", "Datebook", "Thank-you card", "Walk with a friend"];
    for (const l of labels) expect([l, (await db.query<{ p: string }>("select guess_pillar($1) p", [l])).rows[0].p]).toEqual([l, guessPillar(l)]);
    for (let n = 0; n <= 60; n++) expect((await db.query<{ s: number }>("select pet_stage($1) s", [n])).rows[0].s).toBe(stageFor(n).stage);
    const stats = {
      habits: [{ habit_id: "1", label: "Gym", total: 7, week: 0, pillar: null }, { habit_id: "2", label: "Yoga", total: 4, week: 0, pillar: "rest" },
        { habit_id: "3", label: "Read", total: 30, week: 0, pillar: null }, { habit_id: "4", label: "Zzz", total: 2, week: 0, pillar: null },
        { habit_id: "5", label: "Text a friend", total: 4, week: 0, pillar: "heart" }, { habit_id: "6", label: "Call family", total: 3, week: 0, pillar: null }],
      cheers_sent: 3, cheers_received: 5, shared_days: 9, active_days: 26,
    } as unknown as MyStats;
    for (const s of pillarStates(stats))
      expect([s.pillar.id, (await db.query<{ n: number }>("select pet_points($1,$2) n", [JSON.stringify(stats), s.pillar.id])).rows[0].n]).toEqual([s.pillar.id, s.points]);
    expect(STAGE_AT).toHaveLength(5);
    expect(PILLARS).toHaveLength(6);
  });

  it("shows existing progress on the first visit without replaying six evolutions", async () => {
    const g = await visit();
    expect(g.pets.map((p) => p.pet)).toEqual(PILLARS.map((p) => p.id));
    expect(g.pets.every((p) => p.evolved_from === null)).toBe(true);
    expect(pillarStates(g.stats).find((s) => s.pillar.id === "body")!.stage).toBe(2);
    expect(find(g, "body")).toMatchObject({ food: 80, water: 80, energy: 100, happiness: 70, activity: "awake", dormant: false });
  });

  it("hatches once with starting values, and evolving keeps the pet's care", async () => {
    await visit();
    await checkIns(alex, habits[1], 3);
    await at(5);
    const hatched = find(await visit(), "mind");
    expect(hatched).toMatchObject({ evolved_from: 0, food: 80, water: 80, energy: 100, happiness: 70 });
    expect(find(await visit(), "mind").evolved_from).toBeNull();

    await setPet("mind", { food: 55, happiness: 50 });
    await checkIns(alex, habits[1], 7, 4);
    const evolved = find(await visit(), "mind");
    expect(evolved).toMatchObject({ evolved_from: 1, food: 55 });
    expect(evolved.happiness).toBe(62); // 7 real tasks, capped at +12
  });

  it("eggs refuse care and never get hungry", async () => {
    await visit();
    await expect(care("mind", "feed")).rejects.toThrow("pet_not_hatched");
    await at(40);
    await visit();
    expect((await db.query<{ food: number }>("select food from garden_pets where user_id=$1 and pet='mind'", [alex])).rows[0].food).toBe(80);
  });

  it("caring never changes LP, check-ins or pillar points", async () => {
    const before = (await visit()).stats;
    await setPet("body", { food: 10, water: 10, energy: 30 });
    for (const a of ["feed", "drink", "sleep", "wake"]) await care("body", a);
    expect((await visit()).stats).toEqual(before);
  });

  it("undoing and redoing a check-in earns happiness once", async () => {
    await visit(); await setPet("body", { happiness: 40 });
    await checkIns(alex, habits[0], 1, 0);
    expect(find(await visit(), "body").happiness).toBe(44);
    await db.query("delete from checkins where checkin_date = date '2026-12-30'");
    await visit();
    await checkIns(alex, habits[0], 1, 0);
    expect(find(await visit(), "body").happiness).toBe(44);
  });
});

describe("care", () => {
  beforeEach(async () => { await visit(); });

  it("feeds and waters up to 60, never past 100, with a fair share of happiness", async () => {
    await setPet("body", { food: 20, water: 70, happiness: 50 });
    const fed = await care("body", "feed");
    expect(fed).toMatchObject({ result: "done", pet: { food: 80, happiness: 56 } });
    expect(await care("body", "drink")).toMatchObject({ result: "done", pet: { water: 100, happiness: 59 } });
  });

  it("a full pet politely refuses, so repeating earns nothing", async () => {
    await setPet("body", { food: 95, water: 95, energy: 95, happiness: 50 });
    for (let i = 0; i < 5; i++) {
      expect(await care("body", "feed")).toMatchObject({ result: "refused", reason: "full", pet: { food: 95, happiness: 50 } });
      expect(await care("body", "drink")).toMatchObject({ result: "refused", reason: "full" });
      expect(await care("body", "sleep")).toMatchObject({ result: "refused", reason: "rested", pet: { activity: "awake" } });
    }
  });

  it("applies a repeated request once", async () => {
    await setPet("body", { food: 10, happiness: 50 });
    const id = randomUUID();
    expect((await care("body", "feed", id)).pet.food).toBe(70);
    expect(await care("body", "feed", id)).toMatchObject({ result: "done", pet: { food: 70, happiness: 56 } });
  });

  it("sleeps gradually, survives leaving, and wakes by itself when rested", async () => {
    await setPet("body", { energy: 40, happiness: 50 });
    expect((await care("body", "sleep")).pet).toMatchObject({ activity: "sleeping", wakes_at: "2026-12-30T13:00:00+00:00" });
    await at(0.5);
    expect(find(await look(), "body")).toMatchObject({ activity: "sleeping", energy: 70 });
    expect(find(await visit(), "body")).toMatchObject({ activity: "sleeping", energy: 70, food: 80 });
    await at(1);
    expect(find(await look(), "body")).toMatchObject({ activity: "awake", energy: 100, wakes_at: null });
  });

  it("can be woken early, or carried off to eat", async () => {
    await setPet("body", { energy: 40, food: 30 });
    await care("body", "sleep");
    await at(0.25);
    expect((await care("body", "wake")).pet).toMatchObject({ activity: "awake", energy: 55 });
    await care("body", "sleep");
    expect((await care("body", "feed")).pet).toMatchObject({ activity: "awake", food: 90 });
  });

  it("rejects unknown pets, actions and missing ids", async () => {
    await expect(care("dragon", "feed")).rejects.toThrow("pet_not_hatched");
    await expect(care("body", "win")).rejects.toThrow("invalid_garden_action");
    await expect(call(alex, "select public.care_for_pet($1,'body','feed',null)", [league])).rejects.toThrow("invalid_garden_action");
  });
});

describe("time", () => {
  beforeEach(async () => { await visit(); });

  it("uses the passive rates", async () => {
    await at(10);
    expect(find(await look(), "body")).toMatchObject({ food: 65, water: 60, energy: 70, happiness: 90 });
  });

  it("reading never writes", async () => {
    await at(10); await look();
    expect((await db.query<{ food: number }>("select food from garden_pets where user_id=$1 and pet='body'", [alex])).rows[0].food).toBe(80);
  });

  it("many short visits and one long wait come out the same", async () => {
    for (let h = 1; h <= 20; h++) { await at(h * 0.9); await visit(); }
    const often = find(await look(), "body");
    await db.exec("delete from gardens"); await at(0); await visit(); await at(18);
    const once = find(await look(), "body");
    for (const k of ["food", "water", "energy", "happiness"] as const) expect(Math.abs(often[k] - once[k])).toBeLessThan(1);
  });

  it("neglect lowers happiness slowly, and only to a floor", async () => {
    await setPet("body", { food: 16, water: 16, happiness: 60 });
    await at(10);
    const p = find(await look(), "body");
    expect(p.happiness).toBe(55);
    expect(p.food).toBe(15);
    await setPet("body", { happiness: 36 });
    await at(47);
    expect(find(await look(), "body").happiness).toBe(35);
  });

  it("an exhausted pet lies down by itself", async () => {
    await setPet("body", { energy: 13 });
    await at(1);
    expect(find(await look(), "body")).toMatchObject({ activity: "sleeping" });
    await at(3);
    expect(find(await look(), "body")).toMatchObject({ activity: "awake" });
  });

  it("one visit a day keeps a pet very happy without waking up at night", async () => {
    for (let day = 1; day <= 7; day++) {
      await at(day * 24);
      const p = find(await visit(), "body");
      expect(Math.min(p.food, p.water)).toBeGreaterThanOrEqual(15);
      if (p.food < 90) await care("body", "feed");
      if (p.water < 90) await care("body", "drink");
    }
    expect(find(await look(), "body").happiness).toBe(100);
  });

  it.each([4, 30, 400])("after %i days away pets are dormant, rested and forgiving", async (days) => {
    await at(days * 24);
    const p = find(await look(), "body");
    expect(p).toMatchObject({ dormant: true, activity: "awake", energy: 100 });
    expect(Math.min(p.food, p.water)).toBeGreaterThanOrEqual(40);
    expect(p.happiness).toBeGreaterThanOrEqual(70);
    const back = await visit();
    expect(find(back, "body").dormant).toBe(true);
    expect(pillarStates(back.stats).find((s) => s.pillar.id === "body")!.stage).toBe(2);
    expect(find(await visit(), "body").dormant).toBe(false);
  });

  it("a clock that goes backwards changes nothing", async () => {
    await at(-5);
    expect(find(await visit(), "body")).toMatchObject({ food: 80, water: 80 });
  });

  it("values stay within 0 and 100 whatever happens", async () => {
    for (let i = 0; i < 60; i++) {
      await at(i * 7.3);
      const p: PetCare = (await care("body", ["feed", "drink", "sleep", "wake"][(i * 7) % 4])).pet;
      for (const k of ["food", "water", "energy", "happiness"] as const) { expect(p[k]).toBeGreaterThanOrEqual(0); expect(p[k]).toBeLessThanOrEqual(100); }
    }
    await expect(setPet("body", { food: 101 })).rejects.toThrow();
    await expect(setPet("body", { water: -1 })).rejects.toThrow();
  });
});

describe("privacy", () => {
  it("each person has their own garden and can't touch another's", async () => {
    await checkIns(sam, habits[0], 5);
    await visit(); await visit(sam);
    await setPet("body", { food: 10 });
    await care("body", "feed", randomUUID(), sam);
    expect(find(await look(), "body").food).toBe(10);
    const rows = await as(db, sam, async () => (await db.query<{ user_id: string }>("select user_id from garden_pets")).rows);
    expect(new Set(rows.map((r) => r.user_id))).toEqual(new Set([sam]));
  });

  it("nobody can write rows or call the helpers directly", async () => {
    await visit();
    for (const sql of ["update garden_pets set food = 100", "delete from garden_pets", "insert into gardens(user_id) values (auth.uid())",
      "select garden_balance()", "select pet_stage(3)"]) await expect(rpc(db, alex, sql)).rejects.toThrow(/permission denied/);
  });

  it("needs a session and league membership", async () => {
    for (const sql of ["select garden_state($1)", "select visit_garden($1)"]) {
      await expect(rpc(db, null, sql, [league])).rejects.toThrow(/permission denied/);
      await expect(rpc(db, outsider, sql, [league])).rejects.toThrow("not_a_member");
    }
    await expect(rpc(db, null, "select * from garden_pets")).rejects.toThrow(/permission denied/);
    await expect(care("body", "feed", randomUUID(), outsider)).rejects.toThrow("not_a_member");
  });

  it("remembers that the introduction was seen", async () => {
    expect((await look()).intro_done).toBe(false);
    await rpc(db, alex, "select public.finish_garden_intro()");
    await rpc(db, alex, "select public.finish_garden_intro()");
    expect((await visit()).intro_done).toBe(true);
    expect((await look(sam)).intro_done).toBe(false);
  });
});
