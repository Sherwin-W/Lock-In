import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { addUser, createDb, rpc, setNow, uploadProof } from "./harness";

type Stats = {
  today: string; habits: { label: string; total: number; week: number }[]; total_points: number;
  active_days: number; current_streak: number; best_streak: number; weeks_played: number;
  cheers_sent: number; cheers_received: number; shared_days: number;
};
type Friend = { display_name: string; leagues: string[]; last_checkin: string | null };

let db: PGlite;
let alice: string, bob: string, carol: string, dave: string, league: string, other: string, habits: string[];
const call = async <T>(uid: string, sql: string, params: unknown[] = []) =>
  Object.values(await rpc<Record<string, T>>(db, uid, sql, params))[0] as T;

beforeAll(async () => {
  db = await createDb();
  alice = await addUser(db, "a@example.com", "Alice");
  bob = await addUser(db, "b@example.com", "Bob");
  carol = await addUser(db, "c@example.com", "Carol");
  dave = await addUser(db, "d@example.com", "Dave");
  league = await call<string>(alice, "select public.create_league('Crew','UTC',$1)", [["Gym", "Read"]]);
  other = await call<string>(carol, "select public.create_league('Book club','UTC',$1)", [["Read"]]);
  for (const [uid, lg] of [[bob, league], [alice, other]] as const) {
    const token = (await db.query<{ token: string }>("select token from league_invites where league_id=$1", [lg])).rows[0].token;
    await rpc(db, uid, "select public.join_league($1)", [token]);
  }
  habits = (await db.query<{ id: string }>("select id from league_habits where league_id=$1 order by position", [league])).rows.map((r) => r.id);
});
afterAll(async () => { await db?.close(); });

describe("relaxed photo proof (default)", () => {
  it("accepts undated, old-dated and reused photos, counting them for today", async () => {
    await setNow(db, "2026-03-04T12:00:00Z");
    const p = await uploadProof(db, alice, league);
    const t = await call<{ date: string; points: number }>(alice,
      "select public.submit_checkin($1,$2,$3,$4,null,null)", [league, habits[0], p.path, p.hash]);
    expect(t).toMatchObject({ date: "2026-03-04", points: 1 });
    // Same file again, with an EXIF date from last year: still fine for another habit.
    const p2 = await uploadProof(db, alice, league);
    const t2 = await call<{ points: number }>(alice,
      "select public.submit_checkin($1,$2,$3,$4,'2025-01-01 08:00',0)", [league, habits[1], p2.path, p.hash]);
    expect(t2.points).toBe(2);
  });

  it("still refuses a second check-in for the same habit and day, and foreign files", async () => {
    const p = await uploadProof(db, alice, league);
    await expect(call(alice, "select public.submit_checkin($1,$2,$3,$4,null,null)", [league, habits[0], p.path, p.hash]))
      .rejects.toThrow("already_checked_in");
    const bobs = await uploadProof(db, bob, league);
    await expect(call(alice, "select public.submit_checkin($1,$2,$3,$4,null,null)", [league, habits[0], bobs.path, bobs.hash]))
      .rejects.toThrow("invalid_photo");
  });
});

describe("my_stats", () => {
  it("counts habits, streaks, shared days and cheers for the caller only", async () => {
    // Alice: Mar 1, 2, 3 (+ Mar 4 from above) -> streak 4. Bob: Mar 2 only.
    for (const d of ["2026-03-01", "2026-03-02", "2026-03-03"]) {
      await db.query("insert into checkins(league_id,user_id,habit_id,checkin_date) values ($1,$2,$3,$4)", [league, alice, habits[0], d]);
    }
    await db.query("insert into checkins(league_id,user_id,habit_id,checkin_date) values ($1,$2,$3,'2026-03-02')", [league, bob, habits[1]]);
    await db.query("insert into league_cheers values ($1,$2,$3,'2026-03-02'), ($1,$3,$2,'2026-03-03')", [league, alice, bob]);

    const s = await call<Stats>(alice, "select public.my_stats($1)", [league]);
    expect(s.habits).toEqual([
      { habit_id: habits[0], label: "Gym", total: 4, week: 3 }, // week starts Mon Mar 2
      { habit_id: habits[1], label: "Read", total: 1, week: 1 },
    ].map(({ label, total, week }) => expect.objectContaining({ label, total, week })));
    expect(s).toMatchObject({
      total_points: 5, active_days: 4, current_streak: 4, best_streak: 4,
      weeks_played: 2, cheers_sent: 1, cheers_received: 1, shared_days: 1,
    });

    await setNow(db, "2026-03-07T12:00:00Z"); // two days missed: streak broken
    expect(await call<Stats>(alice, "select public.my_stats($1)", [league])).toMatchObject({ current_streak: 0, best_streak: 4 });
    await expect(call(dave, "select public.my_stats($1)", [league])).rejects.toThrow("not_a_member");
  });
});

describe("my_friends", () => {
  it("lists people who share a league with me, once each", async () => {
    const f = await call<Friend[]>(alice, "select public.my_friends()");
    expect(f.map((x) => [x.display_name, x.leagues])).toEqual([["Bob", ["Crew"]], ["Carol", ["Book club"]]]);
    expect(f[0].last_checkin).toBe("2026-03-02");
    expect(await call<Friend[]>(dave, "select public.my_friends()")).toEqual([]);
  });
});
