import { afterAll, beforeAll, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createDb, addUser, as, rpc, uploadProof } from "./harness";
import type { SocialState } from "../../src/features/progression/types";
import type { LeagueSnapshot } from "../../src/features/progression/actions";

let db: PGlite;
let alice: string, bob: string, carol: string, league: string, habit: string;
const call = <T>(user: string, sql: string, args: unknown[] = []) => rpc<Record<string, T>>(db, user, sql, args).then((r) => Object.values(r)[0]);
beforeAll(async () => {
  db = await createDb();
  alice = await addUser(db, "a@example.com", "Alice"); bob = await addUser(db, "b@example.com", "Bob"); carol = await addUser(db, "c@example.com", "Carol");
  league = await call<string>(alice, "select public.create_league('Duo','UTC',$1)", [["Walk"]]);
  const token = (await db.query<{ token: string }>("select token from league_invites where league_id=$1", [league])).rows[0].token;
  await call(bob, "select public.join_league($1)", [token]);
  habit = (await db.query<{ id: string }>("select id from league_habits where league_id=$1", [league])).rows[0].id;
});
afterAll(async () => { await db?.close(); });

it("limits high-fives to once per friend per local day and keeps them in the league", async () => {
  const cheer = () => call<SocialState>(alice, "select public.send_cheer($1,$2)", [league, bob]);
  expect((await cheer()).sent).toEqual([bob]);
  expect((await cheer()).sent).toEqual([bob]);
  expect((await call<SocialState>(bob, "select public.league_social($1)", [league])).received).toEqual(["Alice"]);
  await expect(call(alice, "select public.send_cheer($1,$2)", [league, alice])).rejects.toThrow("invalid_recipient");
  await expect(call(alice, "select public.send_cheer($1,$2)", [league, carol])).rejects.toThrow("invalid_recipient");
  await expect(call(carol, "select public.league_social($1)", [league])).rejects.toThrow("not_a_member");
});
it("plans are explicit, opt-in and cancelable; joining never creates a check-in", async () => {
  const social = await call<SocialState>(alice, "select public.make_plan($1,$2,(now() at time zone 'UTC') + interval '1 day')", [league, habit]);
  const id = social.plan!.id;
  expect(social.plan!.participants).toHaveLength(1);
  await expect(call(alice, "select public.make_plan($1,$2,(now() at time zone 'UTC') + interval '2 days')", [league, habit])).rejects.toThrow("plan_exists");
  const joined = await call<SocialState>(bob, "select public.respond_to_plan($1,true)", [id]);
  expect(joined.plan!.participants).toHaveLength(2);
  expect((await call<SocialState>(bob, "select public.respond_to_plan($1,true)", [id])).plan!.participants).toHaveLength(2);
  const snapshot = await call<LeagueSnapshot>(bob, "select public.league_snapshot($1)", [league]);
  expect(snapshot.today.points).toBe(0);
  expect(snapshot.week.members.every((m) => m.points === 0)).toBe(true);
  await expect(call(carol, "select public.respond_to_plan($1,true)", [id])).rejects.toThrow("plan_unavailable");
  await expect(call(bob, "select public.cancel_plan($1)", [id])).rejects.toThrow("not_plan_creator");
  expect((await call<SocialState>(bob, "select public.respond_to_plan($1,false)", [id])).plan!.participants).toHaveLength(1);
  expect((await call<SocialState>(alice, "select public.cancel_plan($1)", [id])).plan).toBeNull();
  await expect(call(bob, "select public.respond_to_plan($1,true)", [id])).rejects.toThrow("plan_unavailable");
});
it("validates plan dates and habits and denies direct social table access", async () => {
  for (const offset of ["-1 day", "8 days"]) {
    await expect(call(alice, "select public.make_plan($1,$2,(now() at time zone 'UTC') + $3::interval)", [league, habit, offset])).rejects.toThrow("invalid_plan_time");
  }
  await expect(call(carol, "select public.make_plan($1,$2,(now() at time zone 'UTC') + interval '1 day')", [league, habit])).rejects.toThrow("not_a_member");
  for (const table of ["league_cheers", "league_plans", "plan_members"]) {
    await expect(as(db, alice, () => db.query(`select * from ${table}`))).rejects.toThrow(/permission denied/);
  }
});
it("returns photo, rank and week from one transaction and rejects duplicate wins", async () => {
  const photo = await uploadProof(db,alice,league);
  const check = () => call<LeagueSnapshot>(alice, "select public.submit_checkin_snapshot($1,$2,$3,$4,now() at time zone 'UTC',0)", [league, habit, photo.path, photo.hash]);
  const first = await check();
  expect(first.today.points).toBe(1);
  expect(first.week.members.find((m) => m.is_me)?.points).toBe(1);
  expect(first.today.date).toBe(first.week.today);
  expect(first.feed[0].proofs[0].path).toBe(photo.path);
  await expect(check()).rejects.toThrow();
  await expect(call(alice, "select public.set_checkin_snapshot($1,$2,true)", [league,habit])).rejects.toThrow(/does not exist/);
});
