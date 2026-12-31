import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { addUser, createDb, rpc } from "./harness";

let db: PGlite;
let alice: string, bob: string, league: string, habit: string;
const EP = "https://push.example.com/alice-phone";
const call = async <T>(uid: string, sql: string, params: unknown[] = []) =>
  Object.values(await rpc<Record<string, T>>(db, uid, sql, params))[0] as T;
/** Runs claim_due_reminders as the service role at a given instant. */
async function claim(at: string) {
  await db.exec("set role service_role");
  try {
    return (await db.query<{ endpoint: string; kind: string }>("select endpoint, kind from public.claim_due_reminders($1)", [at])).rows;
  } finally { await db.exec("reset role"); }
}

beforeAll(async () => {
  db = await createDb();
  alice = await addUser(db, "a@example.com", "Alice");
  bob = await addUser(db, "b@example.com", "Bob");
  league = await call<string>(alice, "select public.create_league('Crew','America/Phoenix',$1)", [["Gym"]]);
  habit = (await db.query<{ id: string }>("select id from league_habits where league_id=$1", [league])).rows[0].id;
});
afterAll(async () => { await db?.close(); });

describe("reminders", () => {
  it("saves, reads and forgets a device's settings", async () => {
    expect(await call(alice, "select public.save_reminders($1,'key','auth','America/Phoenix','19:30',true)", [EP]))
      .toEqual({ remind_at: "19:30", last_call: true });
    expect(await call(alice, "select public.my_reminders($1)", [EP])).toEqual({ remind_at: "19:30", last_call: true, messages: false });
    expect(await call(bob, "select public.my_reminders($1)", [EP])).toBeNull();
    await expect(call(alice, "select public.save_reminders('http://x','k','a','America/Phoenix','19:30',false)")).rejects.toThrow("invalid_subscription");
    await expect(call(alice, "select public.save_reminders($1,'k','a','Mars/Base','19:30',false)", [EP])).rejects.toThrow("invalid_time_zone");
    await expect(rpc(db, alice, "select public.claim_due_reminders()")).rejects.toThrow(/permission denied/);
  });

  it("sends the daily reminder once, at or after the time, only if you haven't checked in", async () => {
    // 19:00 Phoenix = 02:00Z next day. Before the time: nothing.
    expect(await claim("2026-03-05T02:00:00Z")).toEqual([]);
    // 19:45 local: due, once.
    expect(await claim("2026-03-05T02:45:00Z")).toEqual([{ endpoint: EP, kind: "daily" }]);
    expect(await claim("2026-03-05T03:00:00Z")).toEqual([]);
    // Next day Alice checked in: no reminder.
    await db.query("insert into checkins(league_id,user_id,habit_id,checkin_date) values ($1,$2,$3,'2026-03-05')", [league, alice, habit]);
    expect(await claim("2026-03-06T02:45:00Z")).toEqual([]);
    // A day she rests: no reminder either. Three hours late: too late to bother.
    await db.query("insert into rest_days(league_id,user_id,rest_date) values ($1,$2,'2026-03-06')", [league, alice]);
    expect(await claim("2026-03-07T02:45:00Z")).toEqual([]);
    expect(await claim("2026-03-08T05:45:00Z")).toEqual([]);
  });

  it("sends a last call between 1 and 2 am when yesterday is empty", async () => {
    // Mar 7 (local) had nothing. 01:30 local on Mar 8 = 08:30Z.
    expect(await claim("2026-03-08T08:30:00Z")).toEqual([{ endpoint: EP, kind: "last_call" }]);
    expect(await claim("2026-03-08T08:45:00Z")).toEqual([]);
    // Mar 5 had a check-in, so no last call at 01:30 on Mar 6.
    await db.query("update push_subscriptions set last_call_on = null");
    expect(await claim("2026-03-06T08:30:00Z")).toEqual([]);
  });

  it("turning everything off forgets the device; people in no league get nothing", async () => {
    expect(await call(alice, "select public.save_reminders($1,'k','a','America/Phoenix',null,false)", [EP])).toEqual({ remind_at: null, last_call: false });
    expect((await db.query("select 1 from push_subscriptions")).rows).toHaveLength(0);
    await call(bob, "select public.save_reminders('https://push.example.com/bob','k','a','UTC','08:00',false)");
    expect(await claim("2026-03-09T08:10:00Z")).toEqual([]);
  });
});
