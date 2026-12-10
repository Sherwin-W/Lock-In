import { afterAll, beforeAll, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createDb, addUser, as, rpc } from "./harness";
import type { WeekState } from "../../src/features/progression/types";

let db: PGlite;
let alice: string, bob: string, outsider: string, league: string, habit: string;
beforeAll(async () => {
  db = await createDb();
  alice = await addUser(db, "a@example.com", "Alice");
  bob = await addUser(db, "b@example.com", "Bob");
  outsider = await addUser(db, "c@example.com", "Carol");
  league = (await rpc<{ id: string }>(db, alice, "select public.create_league('Together','America/Los_Angeles',$1) as id", [["Walk"]])).id;
  const token = (await db.query<{ token: string }>("select token from league_invites where league_id = $1", [league])).rows[0].token;
  await rpc(db, bob, "select public.join_league($1)", [token]);
  habit = (await db.query<{ id: string }>("select id from league_habits where league_id = $1", [league])).rows[0].id;
  for (const [user, date] of [[alice, "2026-03-02"], [alice, "2026-03-03"], [bob, "2026-03-03"], [alice, "2026-03-05"], [bob, "2026-03-05"], [alice, "2026-03-07"], [bob, "2026-03-07"]]) {
    await db.query("insert into checkins(league_id,user_id,habit_id,checkin_date) values ($1,$2,$3,$4)", [league, user, habit, date]);
  }
});
afterAll(async () => { await db?.close(); });

async function weekOn(user: string, date: string): Promise<WeekState> {
  // Admin-only time fixture. The API cannot supply dates or execute this helper.
  await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub: user })]);
  try { return (await db.query<{ week: WeekState }>("select public.league_week_on($1,$2) as week", [league, date])).rows[0].week; }
  finally { await db.exec("select set_config('request.jwt.claims', '', false)"); }
}

it("counts shared days only when both friends contribute, retaining private task details", async () => {
  const week = await weekOn(alice, "2026-03-08");
  expect(week.days.filter((d) => d.participants >= 2)).toHaveLength(3);
  expect(week.days[0]).toEqual({ date: "2026-03-02", points: 1, participants: 1 });
  expect(week.members.find((m) => m.is_me)).toMatchObject({ points: 4, active_days: 4 });
  expect(week.members.find((m) => !m.is_me)).toMatchObject({ points: 3, active_days: 3 });
  expect(week.members.every((m) => !("habits" in m))).toBe(true);
});
it("resets on Monday, preserves recap and best week, and uses the DST-correct reset instant", async () => {
  const sunday = await weekOn(alice, "2026-03-08");
  expect(new Date(sunday.resets_at).toISOString()).toBe("2026-03-09T07:00:00.000Z");
  const monday = await weekOn(alice, "2026-03-09");
  expect(monday.members.every((m) => m.points === 0)).toBe(true);
  expect(monday.days.every((d) => d.points === 0 && d.participants === 0)).toBe(true);
  expect(monday.history[0]).toMatchObject({ week_start: "2026-03-02", points: 4, active_days: 4, shared_days: 3 });
  expect(monday.best_points).toBe(4);
});
it("rejects outsiders and keeps date simulation inaccessible to API roles", async () => {
  await expect(rpc(db, outsider, "select public.league_week($1)", [league])).rejects.toThrow("not_a_member");
  await expect(as(db, alice, () => db.query("select public.league_week_on($1,'2026-03-08')", [league]))).rejects.toThrow(/permission denied/);
  const current = (await rpc<{ week: WeekState }>(db, alice, "select public.league_week($1) as week", [league])).week;
  expect(current.habit_count).toBe(1);
  expect(current.members).toHaveLength(2);
});
