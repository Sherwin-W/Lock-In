import type { LeagueSnapshot } from "../../src/features/progression/actions";
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { addUser, as, createDb, rpc, setNow, uploadProof } from "./harness";

type Habit = { habit_id: string; completed: boolean; checkin_id: string | null; status: string | null; counts: boolean };
type Today = { date: string; points: number; habits: Habit[]; grace: { date: string; points: number; habits: Habit[] } | null };
type Round = {
  challenge_id: string; round: number; open: boolean; result: string | null;
  legit: number | null; not_legit: number | null; eligible: number; my_vote: boolean | null; can_vote: boolean;
};
type FeedItem = {
  checkin_id: string; display_name: string; habit_label: string; checkin_date: string; status: string;
  counts: boolean; can_challenge: boolean; can_appeal: boolean; proofs: { path: string; round: number; note: string | null }[];
  rounds: Round[];
};
type Standings = { rows: { display_name: string; points: number; trust: number }[] };

let db: PGlite;
const call = <T>(uid: string | null, sql: string, params: unknown[] = []) =>
  rpc<Record<string, T>>(db, uid, sql, params).then((r) => Object.values(r)[0] as T);

const today = (uid: string, lg: string) => call<Today>(uid, "select public.league_today($1)", [lg]);
const feed = (uid: string, lg: string) => call<FeedItem[]>(uid, "select public.league_feed($1)", [lg]);
const standings = (uid: string, lg: string) => call<Standings>(uid, "select public.league_standings($1)", [lg]);
const submit = async (uid: string, lg: string, habit: string, taken: string | null, offset: number | null = null) => {
  const p = await uploadProof(db, uid, lg);
  return call<Today>(uid, "select public.submit_checkin($1,$2,$3,$4,$5::timestamp,$6)", [lg, habit, p.path, p.hash, taken, offset]);
};
const challenge = (uid: string, checkin: string) => call<string>(uid, "select public.challenge_checkin($1)", [checkin]);
const vote = (uid: string, ch: string, legit: boolean) => call(uid, "select public.cast_vote($1,$2)", [ch, legit]);
const appeal = async (uid: string, lg: string, checkin: string, taken: string, note: string | null = null) => {
  const p = await uploadProof(db, uid, lg);
  return call(uid, "select public.appeal_checkin($1,$2,$3,$4::timestamp,0,$5)", [checkin, p.path, p.hash, taken, note]);
};
const hours = (base: string, h: number) => new Date(Date.parse(base) + h * 3_600_000).toISOString();

async function makeLeague(owner: string, tz: string, labels: string[], members: string[]) {
  const lg = await call<string>(owner, "select public.create_league($1,$2,$3)", ["L", tz, labels]);
  for (const m of members) await db.query("insert into league_members (league_id,user_id) values ($1,$2)", [lg, m]);
  await db.query("update league_members set joined_at='2026-01-01T00:00:00Z' where league_id=$1", [lg]);
  const habits = (await db.query<{ id: string }>("select id from league_habits where league_id=$1 order by position", [lg])).rows.map((r) => r.id);
  return { lg, habits };
}

let alice: string, bob: string, carol: string, dave: string, erin: string, outsider: string;

beforeAll(async () => {
  db = await createDb();
  // These tests cover the strict photo rules (off by default for now).
  await db.query("insert into app_config values ('strict_proof', 'true')");
  alice = await addUser(db, "alice@example.com", "Alice");
  bob = await addUser(db, "bob@example.com", "Bob");
  carol = await addUser(db, "carol@example.com", "Carol");
  dave = await addUser(db, "dave@example.com", "Dave");
  erin = await addUser(db, "erin@example.com", "Erin");
  outsider = await addUser(db, "olly@example.com", "Olly");
});

describe("photo dates (league in America/Phoenix, UTC-7)", () => {
  let lg: string, h: string[];
  beforeAll(async () => {
    ({ lg, habits: h } = await makeLeague(alice, "America/Phoenix", ["a", "b", "c", "d", "e"], [bob]));
  });

  it("counts a photo taken today, read in the league's zone when there's no offset", async () => {
    await setNow(db, "2026-03-04T20:00:00Z"); // 13:00 local
    const t = await submit(alice, lg, h[0], "2026-03-04 09:00:00");
    expect(t.date).toBe("2026-03-04");
    expect(t.points).toBe(1);
    expect(t.grace).toBeNull();
  });

  it("uses the photo's own UTC offset when present", async () => {
    await setNow(db, "2026-03-04T22:00:00Z"); // 15:00 local, Mar 4
    // Wall clock says Mar 5 05:00 at +08:00 = Mar 4 21:00Z = Mar 4 14:00 Phoenix.
    const t = await submit(alice, lg, h[1], "2026-03-05 05:00:00", 480);
    expect(t.habits[1].completed).toBe(true);
  });

  it("rejects old, undated and future photos", async () => {
    await setNow(db, "2026-03-04T22:00:00Z");
    await expect(submit(alice, lg, h[2], "2026-03-03 23:30:00")).rejects.toThrow("photo_not_today");
    await expect(submit(alice, lg, h[2], null)).rejects.toThrow("photo_missing_date");
    await expect(submit(alice, lg, h[2], "2026-03-04 18:00:00")).rejects.toThrow("photo_in_future");
  });

  it("keeps yesterday open until 02:00 and credits the photo's day", async () => {
    await setNow(db, "2026-03-05T08:30:00Z"); // Mar 5 01:30 local
    const t = await submit(alice, lg, h[2], "2026-03-04 23:59:00");
    expect(t.date).toBe("2026-03-05");
    expect(t.points).toBe(0);
    expect(t.grace?.date).toBe("2026-03-04");
    expect(t.grace?.points).toBe(3);
    expect(t.grace?.habits[2]).toMatchObject({ completed: true, status: "clear", counts: true });
  });

  it("closes yesterday at 02:00, for both new check-ins and undo", async () => {
    await setNow(db, "2026-03-05T09:30:00Z"); // 02:30 local
    await expect(submit(alice, lg, h[3], "2026-03-04 23:00:00")).rejects.toThrow("photo_not_today");
    expect((await today(alice, lg)).grace).toBeNull();
    await expect(
      call(alice, "select public.undo_checkin($1,$2,'2026-03-04')", [lg, h[0]]),
    ).rejects.toThrow("day_closed");
  });

  it("never accepts the same photo twice", async () => {
    await setNow(db, "2026-03-05T20:00:00Z");
    const p = await uploadProof(db, alice, lg);
    await call(alice, "select public.submit_checkin($1,$2,$3,$4,'2026-03-05 10:00',null)", [lg, h[0], p.path, p.hash]);
    const p2 = await uploadProof(db, alice, lg);
    await expect(
      call(alice, "select public.submit_checkin($1,$2,$3,$4,'2026-03-05 10:00',null)", [lg, h[1], p2.path, p.hash]),
    ).rejects.toThrow("photo_reused");
  });

  it("only accepts the caller's own uploaded file", async () => {
    await setNow(db, "2026-03-05T20:00:00Z");
    const hash = "a".repeat(64);
    const missing = `${lg}/${alice}/00000000-0000-4000-8000-000000000000.jpg`;
    await expect(
      call(alice, "select public.submit_checkin($1,$2,$3,$4,'2026-03-05 10:00',null)", [lg, h[1], missing, hash]),
    ).rejects.toThrow("invalid_photo");
    const bobs = await uploadProof(db, bob, lg);
    await expect(
      call(alice, "select public.submit_checkin($1,$2,$3,$4,'2026-03-05 10:00',null)", [lg, h[1], bobs.path, hash]),
    ).rejects.toThrow("invalid_photo");
    await expect(uploadProof(db, bob, "00000000-0000-4000-8000-000000000000")).rejects.toThrow(/row-level security/i);
    await expect(
      as(db, bob, () => db.query("insert into storage.objects (bucket_id,name) values ('proofs',$1)", [`${lg}/${alice}/x.jpg`])),
    ).rejects.toThrow(/row-level security/i);
  });

  it("undo returns the files to delete", async () => {
    await setNow(db, "2026-03-05T20:00:00Z");
    const t = await submit(alice, lg, h[4], "2026-03-05 11:00:00");
    const after = await call<Today & { removed_paths: string[] }>(alice, "select public.undo_checkin($1,$2,$3::date)", [lg, h[4], t.date]);
    expect(after.removed_paths).toHaveLength(1);
    expect(after.habits[4].completed).toBe(false);
  });
});

describe("challenges, appeals and trust (4 voters)", () => {
  // Alice logs five habits at T0; Bob challenges all five an hour later.
  const T0 = "2026-04-06T12:00:00Z"; // Monday
  let lg: string, h: string[];
  const ck: string[] = [];
  const ch: string[] = [];

  beforeAll(async () => {
    ({ lg, habits: h } = await makeLeague(alice, "UTC", ["s1", "s2", "s3", "s4", "s5"], [bob, carol, dave]));
    await setNow(db, T0);
    for (const habit of h) {
      const t = await submit(alice, lg, habit, "2026-04-06 11:00:00");
      ck.push(t.habits.find((x) => x.habit_id === habit)!.checkin_id!);
    }
    await submit(bob, lg, h[0], "2026-04-06 11:00:00");
  });

  it("guards who can challenge", async () => {
    await setNow(db, hours(T0, 1));
    await expect(challenge(alice, ck[0])).rejects.toThrow("cannot_challenge_own");
    await expect(challenge(outsider, ck[0])).rejects.toThrow("invalid_checkin");
    for (const c of ck) ch.push(await challenge(bob, c));
    await expect(challenge(carol, ck[0])).rejects.toThrow("already_challenged");
    const t = await today(alice, lg);
    expect(t.habits.map((x) => x.status)).toEqual(Array(5).fill("challenged"));
    expect(t.points).toBe(5); // challenged check-ins still count
  });

  it("keeps votes blind and limits who votes", async () => {
    // Erin joins (T0+3.5h) after every challenge and appeal round opened.
    await db.query("insert into league_members (league_id,user_id,joined_at) values ($1,$2,$3)", [lg, erin, hours(T0, 3.5)]);
    await setNow(db, hours(T0, 2));
    await expect(vote(erin, ch[2], true)).rejects.toThrow("not_eligible");
    await expect(vote(alice, ch[2], true)).rejects.toThrow("cannot_vote_own");
    await expect(call(alice, "select public.undo_checkin($1,$2,'2026-04-06')", [lg, h[2]])).rejects.toThrow("checkin_challenged");
    await expect(as(db, bob, () => db.query("select * from challenge_votes"))).rejects.toThrow(/permission denied/i);

    const item = (await feed(bob, lg)).find((f) => f.checkin_id === ck[2])!;
    expect(item.rounds[0]).toMatchObject({ open: true, my_vote: false, legit: null, not_legit: null, eligible: 3 });
    const carols = (await feed(carol, lg)).find((f) => f.checkin_id === ck[2])!;
    expect(carols.rounds[0]).toMatchObject({ my_vote: null, can_vote: true });
    expect((await feed(erin, lg)).find((f) => f.checkin_id === ck[2])!.rounds[0].can_vote).toBe(false);
  });

  it("closes a round once everyone has voted, by majority", async () => {
    await setNow(db, hours(T0, 2));
    await vote(carol, ch[0], false); // s1: 2 not legit, 1 legit -> rejected
    await vote(dave, ch[0], true);
    await vote(carol, ch[1], true); // s2: 2 legit, 1 not legit -> upheld
    await vote(dave, ch[1], true);
    await vote(carol, ch[3], true); // s4: 1-1 so far
    await vote(carol, ch[4], false); // s5: rejected 3-0
    await vote(dave, ch[4], false);
    await expect(vote(dave, ch[0], false)).rejects.toThrow("voting_closed");

    const t = await today(alice, lg);
    expect(t.habits.map((x) => x.status)).toEqual(["rejected", "upheld", "challenged", "challenged", "rejected"]);
    expect(t.points).toBe(3);
    const s1 = (await feed(bob, lg)).find((f) => f.checkin_id === ck[0])!;
    expect(s1.rounds[0]).toMatchObject({ open: false, result: "rejected", legit: 1, not_legit: 2 });
    expect((await feed(alice, lg)).find((f) => f.checkin_id === ck[0])!.can_appeal).toBe(true);
  });

  it("appeal needs a same-day photo, reopens voting, and can restore the point", async () => {
    await setNow(db, hours(T0, 3));
    await expect(appeal(alice, lg, ck[4], "2026-04-05 10:00:00")).rejects.toThrow("photo_wrong_day");
    await appeal(alice, lg, ck[4], "2026-04-06 14:30:00", "Here's the gym check-in screen too");
    await expect(appeal(alice, lg, ck[4], "2026-04-06 14:35:00")).rejects.toThrow("cannot_appeal");
    let item = (await feed(carol, lg)).find((f) => f.checkin_id === ck[4])!;
    expect(item.status).toBe("appealing");
    expect(item.proofs.map((p) => [p.round, p.note])).toEqual([[1, null], [2, "Here's the gym check-in screen too"]]);
    expect(item.rounds[1]).toMatchObject({ round: 2, open: true, my_vote: null, can_vote: true });

    await setNow(db, hours(T0, 4));
    await vote(bob, item.rounds[1].challenge_id, true);
    await vote(carol, item.rounds[1].challenge_id, true);
    await vote(dave, item.rounds[1].challenge_id, false);
    item = (await feed(carol, lg)).find((f) => f.checkin_id === ck[4])!;
    expect(item).toMatchObject({ status: "upheld", counts: true });
  });

  it("finalises rejections after the 24h appeal window", async () => {
    await setNow(db, hours(T0, 30));
    await expect(appeal(alice, lg, ck[0], "2026-04-06 09:00:00")).rejects.toThrow("cannot_appeal");
    expect((await feed(alice, lg)).find((f) => f.checkin_id === ck[0])!.can_appeal).toBe(false);
  });

  it("closes the challenge window 48h after the check-in", async () => {
    await setNow(db, hours(T0, 49));
    const bobs = (await feed(carol, lg)).find((f) => f.display_name === "Bob")!;
    expect(bobs.can_challenge).toBe(false);
    await expect(challenge(carol, bobs.checkin_id)).rejects.toThrow("challenge_window_closed");
  });

  it("lets a check-in stand on a tie or with no quorum", async () => {
    await setNow(db, hours(T0, 50)); // past the 48h deadline of s3 and s4
    const f = await feed(bob, lg);
    const of = (id: string) => f.find((x) => x.checkin_id === id)!;
    expect(ck.map((id) => of(id).status)).toEqual(["rejected", "upheld", "upheld", "upheld", "upheld"]);
    expect(of(ck[2]).rounds[0]).toMatchObject({ result: "stands", legit: 0, not_legit: 1 });
    expect(of(ck[3]).rounds[0]).toMatchObject({ result: "stands", legit: 1, not_legit: 1 });
  });

  it("awards trust to voters who matched the final, decisive outcome", async () => {
    await setNow(db, hours(T0, 50));
    const s = await standings(bob, lg);
    const by = Object.fromEntries(s.rows.map((r) => [r.display_name, r]));
    // s1 rejected: Bob, Carol. s2 upheld: Carol, Dave. s5 upheld on appeal
    // (latest votes): Bob, Carol. Ties / no quorum (s3, s4) award nothing.
    expect([by.Bob.trust, by.Carol.trust, by.Dave.trust, by.Alice.trust]).toEqual([2, 3, 1, 0]);
    expect(by.Alice.points).toBe(4);
    const snapshot = await call<LeagueSnapshot>(bob, "select public.league_snapshot($1)", [lg]);
    expect(snapshot.week.members.find(m => m.user_id === carol)?.trust).toBe(3);
  });
});

describe("two-person leagues", () => {
  it("one challenge decides, appeals work, and no trust is awarded", async () => {
    const { lg, habits } = await makeLeague(alice, "UTC", ["Gym"], [bob]);
    const T = "2026-05-04T12:00:00Z";
    await setNow(db, T);
    const ck = (await submit(alice, lg, habits[0], "2026-05-04 11:00:00")).habits[0].checkin_id!;
    await setNow(db, hours(T, 1));
    await challenge(bob, ck);
    expect((await today(alice, lg)).habits[0]).toMatchObject({ status: "rejected", counts: false });

    await appeal(alice, lg, ck, "2026-05-04 12:30:00");
    const r2 = (await feed(bob, lg))[0].rounds[1].challenge_id;
    await vote(bob, r2, true);
    expect((await today(alice, lg)).habits[0]).toMatchObject({ status: "upheld", counts: true });
    expect((await standings(alice, lg)).rows.map((r) => r.trust)).toEqual([0, 0]);
  });
});

describe("photo decisions across the weekly experience", () => {
  it("removes and restores LP, active/shared days, history and best week together", async () => {
    const {lg,habits} = await makeLeague(alice,"UTC",["Walk"],[bob]);
    await setNow(db,"2026-07-06T12:00:00Z");
    const ck = (await submit(alice,lg,habits[0],"2026-07-06 11:00:00",0)).habits[0].checkin_id!;
    await submit(bob,lg,habits[0],"2026-07-06 11:00:00",0);
    const snapshot = () => call<LeagueSnapshot>(alice,"select public.league_snapshot($1)",[lg]);
    let state = await snapshot();
    expect(state.week.days[0]).toMatchObject({points:1,participants:2});
    expect(state.week.best_points).toBe(1);
    await challenge(bob,ck);
    state = await snapshot();
    expect(state.today.points).toBe(0);
    expect(state.week.members.find(m=>m.is_me)).toMatchObject({points:0,today_points:0,active_days:0});
    expect(state.week.days[0]).toMatchObject({points:0,participants:1});
    expect(state.week.best_points).toBe(0);
    expect(state.feed.find(f=>f.checkin_id===ck)).toMatchObject({counts:false,status:"rejected"});
    await setNow(db,"2026-07-13T12:00:00Z");
    state = await snapshot();
    expect(state.week.week_start).toBe("2026-07-13");
    expect(state.week.history[0]).toMatchObject({points:0,active_days:0,shared_days:0});
    // Return within the appeal window; clock controls exist only in the test harness.
    await setNow(db,"2026-07-06T13:00:00Z");
    await appeal(alice,lg,ck,"2026-07-06 12:00:00");
    expect((await snapshot()).week.best_points).toBe(0);
    const round = (await feed(bob,lg)).find(f=>f.checkin_id===ck)!.rounds[1].challenge_id;
    await vote(bob,round,true);
    state = await snapshot();
    expect(state.week.members.find(m=>m.is_me)).toMatchObject({points:1,today_points:1,active_days:1});
    expect(state.week.days[0]).toMatchObject({points:1,participants:2});
    expect(state.week.best_points).toBe(1);
    await setNow(db,"2026-07-13T12:00:00Z");
    state = await snapshot();
    expect(state.week.history[0]).toMatchObject({points:1,active_days:1,shared_days:1});
    expect(state.week.members.every(m=>m.points===0)).toBe(true);
  });
});

describe("proof storage access", () => {
  it("league members can see proofs; owners can only delete unused files", async () => {
    const { lg, habits } = await makeLeague(alice, "UTC", ["Gym"], [bob]);
    await setNow(db, "2026-06-01T12:00:00Z");
    const used = await uploadProof(db, alice, lg);
    await call(alice, "select public.submit_checkin($1,$2,$3,$4,'2026-06-01 10:00',0)", [lg, habits[0], used.path, used.hash]);
    const spare = await uploadProof(db, alice, lg);

    const seen = async (uid: string) =>
      (await as(db, uid, () => db.query<{ name: string }>("select name from storage.objects where name = $1", [used.path]))).rows;
    expect(await seen(bob)).toHaveLength(1);
    expect(await seen(outsider)).toHaveLength(0);

    const del = async (uid: string, path: string) =>
      (await as(db, uid, () => db.query("delete from storage.objects where name = $1", [path]))).affectedRows;
    expect(await del(bob, spare.path)).toBe(0); // not Bob's
    expect(await del(alice, used.path)).toBe(0); // evidence in use
    expect(await del(alice, spare.path)).toBe(1);
  });

  it("feed and voting are members-only", async () => {
    const { lg } = await makeLeague(alice, "UTC", ["Gym"], []);
    await expect(feed(outsider, lg)).rejects.toThrow("not_a_member");
    await expect(as(db, outsider, () => db.query("select * from checkin_proofs"))).rejects.toThrow(/permission denied/i);
    await expect(
      as(db, alice, () => db.query("select public.challenge_tally(gen_random_uuid())")),
    ).rejects.toThrow(/permission denied/i);
  });
});
