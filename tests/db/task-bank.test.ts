import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { addUser, as, createDb, rpc } from "./harness";

type Task = { label: string; category: string; pillar: string };
type Stats = { habits: { label: string; pillar: string | null }[] };
let db: PGlite;
let alice: string, bob: string;
const call = async <T>(uid: string, sql: string, params: unknown[] = []) =>
  Object.values(await rpc<Record<string, T>>(db, uid, sql, params))[0] as T;

beforeAll(async () => {
  db = await createDb();
  alice = await addUser(db, "a@example.com", "Alice");
  bob = await addUser(db, "b@example.com", "Bob");
});
afterAll(async () => { await db?.close(); });

describe("task bank", () => {
  it("lists 120 tasks in six categories, in order", async () => {
    const bank = await call<Task[]>(alice, "select public.task_bank()");
    expect(bank).toHaveLength(120);
    const counts = bank.reduce<Record<string, number>>((m, t) => ({ ...m, [t.category]: (m[t.category] ?? 0) + 1 }), {});
    expect(counts).toEqual({ body: 20, mind: 20, rest: 19, craft: 20, heart: 21, together: 20 });
    expect(bank[0]).toEqual({ label: "Go to the gym", category: "body", pillar: "body" });
    expect(bank.find((t) => t.label === "Group walk")).toEqual({ label: "Group walk", category: "together", pillar: "heart" });
    expect(bank.every((t) => t.label.length <= 40)).toBe(true);
    await expect(as(db, alice, () => db.query("select * from task_bank"))).rejects.toThrow(/permission denied/);
  });

  it("gives bank habits their pillar, whatever the case, and keeps it through renames", async () => {
    const league = await call<string>(alice, "select public.create_league('Crew','UTC',$1)", [["text a friend", "Read 10 pages", "Gym stuff"]]);
    const pillars = async () => (await call<Stats>(alice, "select public.my_stats($1)", [league])).habits.map((h) => [h.label, h.pillar]);
    expect(await pillars()).toEqual([["text a friend", "heart"], ["Read 10 pages", "mind"], ["Gym stuff", null]]);
    const id = (await db.query<{ id: string }>("select id from league_habits where league_id=$1 and label='Gym stuff'", [league])).rows[0].id;
    await call(alice, "select public.rename_habit($1,'Go for a run')", [id]);
    await call(alice, "select public.add_habit($1,'Group walk')", [league]);
    expect(await pillars()).toEqual([["text a friend", "heart"], ["Read 10 pages", "mind"], ["Go for a run", "body"], ["Group walk", "heart"]]);
    // Your own choice still wins over the bank's.
    const read = (await db.query<{ id: string }>("select id from league_habits where league_id=$1 and label='Read 10 pages'", [league])).rows[0].id;
    await call(alice, "select public.set_habit_pillar($1,'heart')", [read]);
    expect((await pillars())[1]).toEqual(["Read 10 pages", "heart"]);
    expect((await call<Stats>(bob, "select public.my_stats($1)", [league]).catch(() => null))).toBeNull();
  });
});
