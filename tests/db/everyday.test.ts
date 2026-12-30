import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { addUser, as, createDb, rpc, setNow, uploadProof } from "./harness";

type Habit = { habit_id: string; label: string; completed: boolean; caption: string | null };
type Today = { date: string; habits: Habit[] };
type Emoji = { emoji: string; count: number; mine: boolean; names: string[] };
type Activity = { unread: number; items: { kind: string; actor_name: string | null; habit_label: string | null; up: number | null; emoji: string | null; unread: boolean }[] };

let db: PGlite;
let alice: string, bob: string, carol: string, dave: string, league: string, habits: string[];
const call = async <T>(uid: string, sql: string, params: unknown[] = []) =>
  Object.values(await rpc<Record<string, T>>(db, uid, sql, params))[0] as T;
const token = async (lg: string) =>
  (await db.query<{ token: string }>("select token from league_invites where league_id=$1 and revoked_at is null", [lg])).rows[0].token;
const join = async (uid: string, lg: string) => rpc(db, uid, "select public.join_league($1)", [await token(lg)]);
const checkIn = async (uid: string, habit: string) => {
  const p = await uploadProof(db, uid, league);
  await call(uid, "select public.submit_checkin($1,$2,$3,$4,null,null)", [league, habit, p.path, p.hash]);
  const id = (await db.query<{ id: string }>("select id from checkins where user_id=$1 and habit_id=$2 order by created_at desc limit 1", [uid, habit])).rows[0].id;
  return { id, path: p.path };
};
const today = (uid: string) => call<Today>(uid, "select public.league_today($1)", [league]);

beforeAll(async () => {
  db = await createDb();
  await setNow(db, "2026-03-04T12:00:00Z"); // a Wednesday
  alice = await addUser(db, "a@example.com", "Alice");
  bob = await addUser(db, "b@example.com", "Bob");
  carol = await addUser(db, "c@example.com", "Carol");
  dave = await addUser(db, "d@example.com", "Dave");
  league = await call<string>(alice, "select public.create_league('Crew','UTC',$1)", [["Gym", "Read"]]);
  await join(bob, league);
  await join(carol, league);
  habits = (await db.query<{ id: string }>("select id from league_habits where league_id=$1 order by position", [league])).rows.map((r) => r.id);
});
afterAll(async () => { await db?.close(); });

describe("host edits", () => {
  it("renames the league; only the host can", async () => {
    expect(await call(alice, "select public.rename_league($1,$2)", [league, "  Lock in crew "])).toBe("Lock in crew");
    await expect(call(bob, "select public.rename_league($1,'Nope')", [league])).rejects.toThrow("not_league_owner");
    await expect(call(alice, "select public.rename_league($1,'  ')", [league])).rejects.toThrow("invalid_name");
  });

  it("adds, renames and retires habits with the usual label rules", async () => {
    const water = await call<string>(alice, "select public.add_habit($1,'Water')", [league]);
    await expect(call(alice, "select public.add_habit($1,'water')", [league])).rejects.toThrow("duplicate_habit");
    await expect(call(bob, "select public.add_habit($1,'Stretch')", [league])).rejects.toThrow("not_league_owner");
    expect(await call(alice, "select public.rename_habit($1,'Drink water')", [water])).toBe("Drink water");
    await expect(call(alice, "select public.rename_habit($1,'gym')", [water])).rejects.toThrow("duplicate_habit");
    expect((await today(bob)).habits.map((h) => h.label)).toEqual(["Gym", "Read", "Drink water"]);

    // Bob checks in on it, then it's retired: off today's list, his point stays.
    await checkIn(bob, water);
    await call(alice, "select public.retire_habit($1)", [water]);
    expect((await today(bob)).habits.map((h) => h.label)).toEqual(["Gym", "Read"]);
    const stats = await call<{ total_points: number; habits: { label: string; retired: boolean }[] }>(bob, "select public.my_stats($1)", [league]);
    expect(stats.total_points).toBe(1);
    expect(stats.habits.at(-1)).toMatchObject({ label: "Drink water", retired: true });
    const p = await uploadProof(db, carol, league);
    await expect(call(carol, "select public.submit_checkin($1,$2,$3,$4,null,null)", [league, water, p.path, p.hash])).rejects.toThrow("invalid_habit");
    await expect(call(alice, "select public.rename_habit($1,'Back')", [water])).rejects.toThrow("invalid_habit");

    // A retired label can be reused; positions are reused up to five active habits.
    for (const l of ["Water", "Walk", "Sleep"]) await call(alice, "select public.add_habit($1,$2)", [league, l]);
    await expect(call(alice, "select public.add_habit($1,'Sixth')", [league])).rejects.toThrow("invalid_habit_count");
    const week = await call<{ habit_count: number }>(alice, "select public.league_week($1)", [league]);
    expect(week.habit_count).toBe(5);
  });

  it("never retires the last habit", async () => {
    const solo = await call<string>(dave, "select public.create_league('Solo','UTC',$1)", [["Run"]]);
    const run = (await db.query<{ id: string }>("select id from league_habits where league_id=$1", [solo])).rows[0].id;
    await expect(call(dave, "select public.retire_habit($1)", [run])).rejects.toThrow("last_habit");
    await db.query("delete from leagues where id=$1", [solo]);
  });
});

describe("captions", () => {
  it("lets you caption your own check-in, shown in today and the feed", async () => {
    const c = await checkIn(alice, habits[0]);
    expect(await call(alice, "select public.set_checkin_caption($1,$2)", [c.id, "  5k in 24 min "])).toBe("5k in 24 min");
    expect((await today(alice)).habits[0]).toMatchObject({ completed: true, caption: "5k in 24 min" });
    const feed = await call<{ checkin_id: string; caption: string }[]>(bob, "select public.league_feed($1)", [league]);
    expect(feed.find((f) => f.checkin_id === c.id)?.caption).toBe("5k in 24 min");
    await expect(call(bob, "select public.set_checkin_caption($1,'mine now')", [c.id])).rejects.toThrow("invalid_checkin");
    await expect(call(alice, "select public.set_checkin_caption($1,$2)", [c.id, "x".repeat(81)])).rejects.toThrow("invalid_caption");
    expect(await call(alice, "select public.set_checkin_caption($1,'')", [c.id])).toBeNull();
  });
});

describe("emoji reactions", () => {
  it("toggles named emoji reactions on other people's photos", async () => {
    const c = (await db.query<{ id: string }>("select id from checkins where user_id=$1 and habit_id=$2", [alice, habits[0]])).rows[0].id;
    expect(await call<Emoji[]>(bob, "select public.toggle_proof_emoji($1,'🔥')", [c])).toEqual([{ emoji: "🔥", count: 1, mine: true, names: ["Bob"] }]);
    await call(carol, "select public.toggle_proof_emoji($1,'🔥')", [c]);
    await call(carol, "select public.toggle_proof_emoji($1,'💪')", [c]);
    expect(await call<Emoji[]>(bob, "select public.toggle_proof_emoji($1,'🔥')", [c])).toEqual([
      { emoji: "🔥", count: 1, mine: false, names: ["Carol"] }, { emoji: "💪", count: 1, mine: false, names: ["Carol"] }]);
    await call(bob, "select public.toggle_proof_emoji($1,'🔥')", [c]);
    await expect(call(alice, "select public.toggle_proof_emoji($1,'🔥')", [c])).rejects.toThrow("cannot_react_own");
    await expect(call(bob, "select public.toggle_proof_emoji($1,'💩')", [c])).rejects.toThrow("invalid_emoji");
    await expect(call(dave, "select public.toggle_proof_emoji($1,'🔥')", [c])).rejects.toThrow("invalid_checkin");
    const feed = await call<{ checkin_id: string; emojis: Emoji[] }[]>(alice, "select public.league_feed($1)", [league]);
    expect(feed.find((f) => f.checkin_id === c)?.emojis.map((e) => [e.emoji, e.count])).toEqual([["🔥", 2], ["💪", 1]]);
    await expect(as(db, bob, () => db.query("select * from proof_emojis"))).rejects.toThrow(/permission denied/);
  });
});

describe("activity inbox", () => {
  it("lists joins, high-fives, thumbs (no names) and emojis, and tracks unread", async () => {
    const c = (await db.query<{ id: string }>("select id from checkins where user_id=$1 and habit_id=$2", [alice, habits[0]])).rows[0].id;
    await call(bob, "select public.react_to_proof($1,1)", [c]);
    await call(carol, "select public.react_to_proof($1,1)", [c]);
    await call(bob, "select public.send_cheer($1,$2)", [league, alice]);
    const a = await call<Activity>(alice, "select public.my_activity()");
    const kinds = a.items.map((i) => i.kind);
    expect(kinds).toEqual(expect.arrayContaining(["joined", "cheer", "thumbs", "emoji"]));
    const thumbs = a.items.find((i) => i.kind === "thumbs")!;
    expect(thumbs).toMatchObject({ habit_label: "Gym", up: 2, actor_name: null });
    expect(a.items.filter((i) => i.kind === "emoji").map((i) => `${i.actor_name} ${i.emoji}`).sort()).toEqual(["Bob 🔥", "Carol 💪", "Carol 🔥"]);
    expect(a.unread).toBe(a.items.length);
    await call(alice, "select public.mark_activity_seen()");
    expect((await call<Activity>(alice, "select public.my_activity()")).unread).toBe(0);
    // Bob sees nothing of Alice's.
    expect((await call<Activity>(bob, "select public.my_activity()")).items.some((i) => i.kind === "thumbs")).toBe(false);
  });
});

describe("rest days and streaks", () => {
  it("keeps a streak alive across a rest day, two per week", async () => {
    // Carol: Mon Mar 2, Tue Mar 3, rest Wed Mar 4, check in Thu Mar 5 -> streak 3.
    for (const d of ["2026-03-02", "2026-03-03"]) {
      await db.query("insert into checkins(league_id,user_id,habit_id,checkin_date) values ($1,$2,$3,$4)", [league, carol, habits[1], d]);
    }
    expect(await call(carol, "select public.set_rest_day($1,'2026-03-04',true)", [league])).toEqual({ rest_today: true, rest_left: 1 });
    await expect(call(carol, "select public.set_rest_day($1,'2026-03-03',true)", [league])).rejects.toThrow("invalid_rest_day");
    await call(carol, "select public.set_rest_day($1,'2026-03-07',true)", [league]);
    await expect(call(carol, "select public.set_rest_day($1,'2026-03-08',true)", [league])).rejects.toThrow("rest_days_used");
    await call(carol, "select public.set_rest_day($1,'2026-03-07',false)", [league]);
    let s = await call<{ current_streak: number; rest_today: boolean; rest_left: number }>(carol, "select public.my_stats($1)", [league]);
    expect(s).toMatchObject({ current_streak: 2, rest_today: true, rest_left: 1 });

    await setNow(db, "2026-03-05T12:00:00Z");
    await db.query("insert into checkins(league_id,user_id,habit_id,checkin_date) values ($1,$2,$3,'2026-03-05')", [league, carol, habits[1]]);
    s = await call(carol, "select public.my_stats($1)", [league]);
    expect(s).toMatchObject({ current_streak: 3, best_streak: 3, rest_today: false });
    // The calendar shows both kinds of day.
    const cal = await call<{ checkins: { date: string }[]; rest_days: string[] }>(carol, "select public.my_calendar($1,'2026-03-01')", [league]);
    expect(cal.checkins.map((c) => c.date)).toEqual(["2026-03-02", "2026-03-03", "2026-03-05"]);
    expect(cal.rest_days).toEqual(["2026-03-04"]);
  });
});

describe("weekly recap", () => {
  it("summarises last week for the caller", async () => {
    await setNow(db, "2026-03-09T12:00:00Z"); // next Monday
    const r = await call<{ week_start: string; points: number; rank: number; active_days: number; top: { name: string } }>(carol, "select public.my_week_recap($1)", [league]);
    expect(r).toMatchObject({ week_start: "2026-03-02", points: 3, rank: 1, active_days: 3, top: { name: "Carol" } });
    await expect(call(dave, "select public.my_week_recap($1)", [league])).rejects.toThrow("not_a_member");
  });
});

describe("leaving and removing members", () => {
  it("the host can't leave; a member can, taking their check-ins and photos", async () => {
    await expect(call(alice, "select public.leave_league($1)", [league])).rejects.toThrow("host_cannot_leave");
    const res = await call<{ removed_paths: string[] }>(bob, "select public.leave_league($1)", [league]);
    expect(res.removed_paths).toHaveLength(1);
    expect((await db.query("select 1 from checkins where user_id=$1", [bob])).rows).toHaveLength(0);
    // Bob may still delete his own file even though he's no longer a member.
    const del = await as(db, bob, () => db.query("delete from storage.objects where bucket_id='proofs' and name=$1 returning name", [res.removed_paths[0]]));
    expect(del.rows).toHaveLength(1);
    await expect(call(bob, "select public.leave_league($1)", [league])).rejects.toThrow("not_a_member");
  });

  it("the host removes a member and the invite link changes", async () => {
    const before = await token(league);
    await expect(call(carol, "select public.remove_member($1,$2)", [league, alice])).rejects.toThrow("not_league_owner");
    await expect(call(alice, "select public.remove_member($1,$2)", [league, alice])).rejects.toThrow("invalid_member");
    const res = await call<{ removed_paths: string[] }>(alice, "select public.remove_member($1,$2)", [league, carol]);
    expect(Array.isArray(res.removed_paths)).toBe(true);
    expect(await token(league)).not.toBe(before);
    await expect(rpc(db, carol, "select public.join_league($1)", [before])).rejects.toThrow("invalid_invite");
    expect((await db.query("select 1 from rest_days where user_id=$1", [carol])).rows).toHaveLength(0);
  });

  it("records a host transfer for the new host's inbox", async () => {
    await join(dave, league);
    await call(alice, "select public.transfer_league($1,$2)", [league, dave]);
    const a = await call<Activity>(dave, "select public.my_activity()");
    expect(a.items[0].kind).toBe("host");
  });
});
