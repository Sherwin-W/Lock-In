import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { addUser, as, createDb, rpc, uploadProof } from "./harness";

type Today = {
  date: string;
  points: number;
  habits: { habit_id: string; label: string; completed: boolean }[];
};
type Standings = {
  week_start: string;
  week_end: string;
  rows: { user_id: string; display_name: string; points: number; rank: number; is_me: boolean }[];
};

let db: PGlite;
let alice: string, bob: string, carol: string;
let league: string, token: string;
let habits: string[];

const call = <T>(uid: string | null, sql: string, params: unknown[] = []) =>
  rpc<Record<string, T>>(db, uid, sql, params).then((r) => Object.values(r)[0] as T);
const today = (uid: string) =>
  call<Today>(uid, "select public.league_today($1)", [league]);
const standings = (uid: string) =>
  call<Standings>(uid, "select public.league_standings($1)", [league]);
// Photo "taken now": UTC wall-clock time with a +00:00 offset.
const nowLocal = () => new Date().toISOString().slice(0, 19);
const checkIn = async (uid: string, habit: string, lg = league) => {
  const p = await uploadProof(db, uid, lg);
  return call<Today>(uid, "select public.submit_checkin($1,$2,$3,$4,$5::timestamp,0)", [lg, habit, p.path, p.hash, nowLocal()]);
};
const undo = (uid: string, habit: string, date: string) =>
  call<Today>(uid, "select public.undo_checkin($1,$2,$3::date)", [league, habit, date]);

beforeAll(async () => {
  db = await createDb();
  alice = await addUser(db, "alice@example.com", "Alice");
  bob = await addUser(db, "bob@example.com", "Bob");
  carol = await addUser(db, "carol@example.com");

  league = await call<string>(alice, "select public.create_league($1,$2,$3)", [
    "Test League",
    "America/Los_Angeles",
    ["Gym", "  Wake up early ", "Study"],
  ]);
  token = (
    await as(db, alice, async () =>
      (await db.query<{ token: string }>("select token from league_invites where league_id=$1", [league])).rows[0],
    )
  ).token;
  await call(bob, "select public.join_league($1)", [token]);
  habits = (await today(alice)).habits.map((h) => h.habit_id);
});

describe("profiles and league creation", () => {
  it("derives display names from metadata or email", async () => {
    const rows = (await db.query<{ display_name: string }>("select display_name from profiles order by display_name")).rows;
    expect(rows.map((r) => r.display_name)).toEqual(["Alice", "Bob", "carol"]);
  });

  it("creates membership, trimmed habits and an invite atomically", async () => {
    const t = await today(alice);
    expect(t.habits.map((h) => h.label)).toEqual(["Gym", "Wake up early", "Study"]);
    expect(token).toHaveLength(64);
  });

  it.each([
    ["no habits", ["Valid", []], "invalid_habit_count"],
    ["six habits", ["Valid", ["a", "b", "c", "d", "e", "f"]], "invalid_habit_count"],
    ["duplicate habits", ["Valid", ["Gym", "gym"]], "duplicate_habit"],
    ["blank name", ["  ", ["Gym"]], "invalid_name"],
  ])("rejects %s", async (_n, [name, list], msg) => {
    await expect(
      call(alice, "select public.create_league($1,'UTC',$2)", [name, list]),
    ).rejects.toThrow(msg as string);
  });

  it("rejects invalid time zones and anonymous callers", async () => {
    await expect(call(alice, "select public.create_league('x','Mars/Base',$1)", [["Gym"]])).rejects.toThrow("invalid_time_zone");
    await expect(call(alice, "select public.create_league('x','EST',$1)", [["Gym"]])).rejects.toThrow("invalid_time_zone");
    await expect(call(null, "select public.create_league('x','UTC',$1)", [["Gym"]])).rejects.toThrow();
  });
});

describe("invites", () => {
  it("join is idempotent for existing members", async () => {
    const again = await call<string>(bob, "select public.join_league($1)", [token]);
    expect(again).toBe(league);
    const n = (await db.query<{ n: number }>("select count(*)::int n from league_members where league_id=$1", [league])).rows[0].n;
    expect(n).toBe(2);
  });

  it("rejects unknown tokens", async () => {
    await expect(call(carol, "select public.join_league('nope')", [])).rejects.toThrow("invalid_invite");
  });

  it("only the owner sees tokens; only the league owner can rotate", async () => {
    const bobSees = await as(db, bob, async () => (await db.query("select * from league_invites")).rows);
    expect(bobSees).toHaveLength(0);
    await expect(call(bob, "select public.rotate_invite($1)", [league])).rejects.toThrow("not_league_owner");
  });

  it("revoked tokens stop admitting new people but still resolve for members", async () => {
    const fresh = await call<string>(alice, "select public.rotate_invite($1)", [league]);
    expect(fresh).not.toBe(token);
    await expect(call(carol, "select public.join_league($1)", [token])).rejects.toThrow("invalid_invite");
    const preview = await as(db, carol, async () => (await db.query("select * from public.preview_invite($1)", [token])).rows);
    expect(preview).toHaveLength(0);
    expect(await call<string>(bob, "select public.join_league($1)", [token])).toBe(league);
    // new token works
    const preview2 = await as(db, carol, async () => (await db.query("select * from public.preview_invite($1)", [fresh])).rows);
    expect(preview2).toHaveLength(1);
  });
});

describe("check-ins", () => {
  it("logs with a photo, refuses a second check-in, and undoes", async () => {
    let t = await checkIn(alice, habits[0]);
    expect(t.points).toBe(1);
    await expect(checkIn(alice, habits[0])).rejects.toThrow("already_checked_in");
    t = await checkIn(alice, habits[1]);
    expect(t.points).toBe(2);
    t = await undo(alice, habits[1], t.date);
    t = await undo(alice, habits[1], t.date); // repeat is a no-op
    expect(t.points).toBe(1);
    expect(t.habits.map((h) => h.completed)).toEqual([true, false, false]);
    expect((await today(bob)).points).toBe(0);
  });

  it("uses the league time zone for the day", async () => {
    const t = await today(alice);
    const expected = (
      await db.query<{ d: string }>("select to_char((now() at time zone 'America/Los_Angeles')::date,'YYYY-MM-DD') d")
    ).rows[0].d;
    expect(t.date).toBe(expected);
  });

  it("rejects non-members and foreign habits", async () => {
    await expect(
      call(carol, "select public.submit_checkin($1,$2,'x','y',now()::timestamp,0)", [league, habits[0]]),
    ).rejects.toThrow("not_a_member");
    const other = await call<string>(alice, "select public.create_league('Other','UTC',$1)", [["X"]]);
    const otherHabit = (
      await db.query<{ id: string }>("select id from league_habits where league_id=$1", [other])
    ).rows[0].id;
    await expect(checkIn(alice, otherHabit)).rejects.toThrow("invalid_habit");
  });

  it("enforces one check-in per league/member/habit/date", async () => {
    await expect(
      db.query("insert into checkins (league_id,user_id,habit_id,checkin_date) select league_id,user_id,habit_id,checkin_date from checkins limit 1"),
    ).rejects.toThrow(/unique|duplicate/i);
  });
});

describe("standings", () => {
  it("includes zero-point members and shares rank on ties", async () => {
    await checkIn(bob, habits[2]);
    const s = await standings(bob);
    expect(s.rows.map((r) => [r.display_name, r.points, r.rank])).toEqual([
      ["Alice", 1, 1],
      ["Bob", 1, 1],
    ]);
    expect(s.rows.find((r) => r.is_me)?.display_name).toBe("Bob");
    // week range is Monday..Sunday
    const start = new Date(s.week_start + "T00:00:00Z");
    expect(start.getUTCDay()).toBe(1);
    expect(new Date(s.week_end + "T00:00:00Z").getUTCDay()).toBe(0);
  });

  it("ranks 1,1,3 and keeps zero members, with stable tie order", async () => {
    // carol cannot read the owner-scoped token; fetch the live one as admin
    const fresh = (await db.query<{ token: string }>("select token from league_invites where league_id=$1 and revoked_at is null", [league])).rows[0].token;
    await call(carol, "select public.join_league($1)", [fresh]);
    const s = await standings(carol);
    expect(s.rows.map((r) => [r.display_name, r.points, r.rank])).toEqual([
      ["Alice", 1, 1],
      ["Bob", 1, 1],
      ["carol", 0, 3],
    ]);
  });
});

describe("date boundaries", () => {
  it("local_date follows the league time zone across UTC midnight", async () => {
    const q = async (ts: string, tz: string) =>
      (await db.query<{ d: string }>("select to_char(public.local_date($1::timestamptz,$2),'YYYY-MM-DD') d", [ts, tz])).rows[0].d;
    expect(await q("2026-03-02T04:30:00Z", "America/Los_Angeles")).toBe("2026-03-01");
    expect(await q("2026-03-02T08:30:00Z", "America/Los_Angeles")).toBe("2026-03-02");
    expect(await q("2026-03-01T16:30:00Z", "Pacific/Auckland")).toBe("2026-03-02");
  });

  it("weeks run Monday through Sunday", async () => {
    const q = async (d: string) =>
      (await db.query<{ d: string }>("select to_char(public.week_start($1::date),'YYYY-MM-DD') d", [d])).rows[0].d;
    expect(await q("2026-03-01")).toBe("2026-02-23"); // Sunday belongs to the prior week
    expect(await q("2026-03-02")).toBe("2026-03-02"); // Monday starts a new one
    expect(await q("2026-03-08")).toBe("2026-03-02");
  });

  it("filters by date: new week starts at zero, old rows are kept", async () => {
    const lg = await call<string>(alice, "select public.create_league('Boundary','UTC',$1)", [["Gym"]]);
    const habit = (await db.query<{ id: string }>("select id from league_habits where league_id=$1", [lg])).rows[0].id;
    for (const d of ["2026-03-01", "2026-03-02", "2026-03-08"]) {
      await db.query("insert into checkins (league_id,user_id,habit_id,checkin_date) values ($1,$2,$3,$4)", [lg, alice, habit, d]);
    }
    const pointsOn = async (d: string) =>
      (await db.query<{ points: number }>("select points from public.standings_on($1,$2::date) where user_id=$3", [lg, d, alice])).rows[0].points;
    expect(await pointsOn("2026-03-01")).toBe(1); // week of Feb 23
    expect(await pointsOn("2026-03-04")).toBe(2); // week of Mar 2 (Mon + Sun)
    expect(await pointsOn("2026-03-09")).toBe(0); // next week starts empty
    const kept = (await db.query<{ n: number }>("select count(*)::int n from checkins where league_id=$1", [lg])).rows[0].n;
    expect(kept).toBe(3);
  });
});

describe("access isolation", () => {
  it("a non-member cannot read league data or history", async () => {
    const dave = await addUser(db, "dave@example.com", "Dave");
    const tables = ["leagues", "league_habits", "league_members", "checkins", "league_invites"];
    for (const t of tables) {
      const rows = await as(db, dave, async () => (await db.query(`select * from ${t}`)).rows);
      expect(rows, t).toHaveLength(0);
    }
    const profiles = await as(db, dave, async () => (await db.query("select display_name from profiles")).rows);
    expect(profiles).toEqual([{ display_name: "Dave" }]);
    await expect(call(dave, "select public.league_standings($1)", [league])).rejects.toThrow("not_a_member");
    await expect(call(dave, "select public.league_today($1)", [league])).rejects.toThrow("not_a_member");
  });

  it("members cannot read each other's check-ins or write tables directly", async () => {
    const bobRows = await as(db, bob, async () => (await db.query("select user_id from checkins")).rows as { user_id: string }[]);
    expect(bobRows.every((r) => r.user_id === bob)).toBe(true);
    await expect(
      as(db, bob, () => db.query("insert into checkins (league_id,user_id,habit_id,checkin_date) values ($1,$2,$3,current_date)", [league, alice, habits[0]])),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      as(db, bob, () => db.query("delete from checkins")),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      as(db, bob, () => db.query("insert into league_members (league_id,user_id) values ($1,$2)", [league, bob])),
    ).rejects.toThrow(/permission denied/i);
  });

  it("users can rename themselves but not others", async () => {
    await as(db, bob, () => db.query("update profiles set display_name='Bobby' where id=$1", [bob]));
    await as(db, bob, () => db.query("update profiles set display_name='Hacked' where id=$1", [alice]));
    const names = (await db.query<{ id: string; display_name: string }>("select id, display_name from profiles where id in ($1,$2)", [alice, bob])).rows;
    expect(names.find((n) => n.id === bob)?.display_name).toBe("Bobby");
    expect(names.find((n) => n.id === alice)?.display_name).toBe("Alice");
  });

  it("internal helpers and anon are not executable", async () => {
    await expect(
      as(db, alice, () => db.query("select * from public.standings_on($1, current_date)", [league])),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      as(db, null, () => db.query("select public.league_today($1)", [league])),
    ).rejects.toThrow(/permission denied/i);
  });
});
