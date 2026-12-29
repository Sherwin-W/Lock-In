import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { addUser, as, createDb, rpc, uploadProof } from "./harness";

type Stats = { habits: { habit_id: string; label: string; total: number; pillar: string | null }[]; display_name?: string; hexagon_public?: boolean };
type Reactions = { up: number; down: number; mine: number | null };
type FeedItem = { checkin_id: string; reactions: Reactions };

let db: PGlite;
let alice: string, bob: string, carol: string, outsider: string, league: string, habits: string[];
const call = async <T>(uid: string, sql: string, params: unknown[] = []) =>
  Object.values(await rpc<Record<string, T>>(db, uid, sql, params))[0] as T;
const join = async (uid: string, lg: string) => {
  const token = (await db.query<{ token: string }>("select token from league_invites where league_id=$1 and revoked_at is null", [lg])).rows[0].token;
  await rpc(db, uid, "select public.join_league($1)", [token]);
};
const checkIn = async (uid: string, habit: string) => {
  const p = await uploadProof(db, uid, league);
  await call(uid, "select public.submit_checkin($1,$2,$3,$4,null,null)", [league, habit, p.path, p.hash]);
  return (await db.query<{ id: string }>("select id from checkins where user_id=$1 and habit_id=$2", [uid, habit])).rows[0].id;
};

beforeAll(async () => {
  db = await createDb();
  alice = await addUser(db, "a@example.com", "Alice");
  bob = await addUser(db, "b@example.com", "Bob");
  carol = await addUser(db, "c@example.com", "Carol");
  outsider = await addUser(db, "o@example.com", "Olly");
  league = await call<string>(alice, "select public.create_league('Crew','UTC',$1)", [["Gym", "Read"]]);
  await join(bob, league);
  await join(carol, league);
  habits = (await db.query<{ id: string }>("select id from league_habits where league_id=$1 order by position", [league])).rows.map((r) => r.id);
});
afterAll(async () => { await db?.close(); });

describe("hexagon privacy and pillars", () => {
  it("lets members view each other's stats unless the hexagon is private", async () => {
    await checkIn(alice, habits[0]);
    const seen = await call<Stats>(bob, "select public.member_stats($1,$2)", [league, alice]);
    expect(seen).toMatchObject({ display_name: "Alice" });
    expect(seen.habits[0]).toMatchObject({ label: "Gym", total: 1, pillar: null });

    expect(await call<boolean>(alice, "select public.set_hexagon_public(false)")).toBe(false);
    await expect(call(bob, "select public.member_stats($1,$2)", [league, alice])).rejects.toThrow("stats_private");
    expect((await call<Stats>(alice, "select public.member_stats($1,$2)", [league, alice])).display_name).toBe("Alice");
    expect((await call<Stats>(alice, "select public.my_stats($1)", [league])).hexagon_public).toBe(false);
    await call(alice, "select public.set_hexagon_public(true)");

    await expect(call(bob, "select public.member_stats($1,$2)", [league, outsider])).rejects.toThrow("invalid_member");
    await expect(call(outsider, "select public.member_stats($1,$2)", [league, alice])).rejects.toThrow("not_a_member");
  });

  it("stores each person's pillar choice per habit", async () => {
    await call(alice, "select public.set_habit_pillar($1,'rest')", [habits[0]]);
    expect((await call<Stats>(alice, "select public.my_stats($1)", [league])).habits[0].pillar).toBe("rest");
    expect((await call<Stats>(bob, "select public.member_stats($1,$2)", [league, alice])).habits[0].pillar).toBe("rest");
    expect((await call<Stats>(bob, "select public.my_stats($1)", [league])).habits[0].pillar).toBeNull();
    await expect(call(alice, "select public.set_habit_pillar($1,'heart')", [habits[0]])).rejects.toThrow("invalid_pillar");
    await expect(call(outsider, "select public.set_habit_pillar($1,'mind')", [habits[0]])).rejects.toThrow("invalid_habit");
    await call(alice, "select public.set_habit_pillar($1,null)", [habits[0]]);
    expect((await call<Stats>(alice, "select public.my_stats($1)", [league])).habits[0].pillar).toBeNull();
  });
});

describe("photo thumbs", () => {
  it("members can thumb others' photos up or down, change or clear it", async () => {
    const ck = await checkIn(bob, habits[1]);
    await expect(call(bob, "select public.react_to_proof($1,1)", [ck])).rejects.toThrow("cannot_react_own");
    await expect(call(outsider, "select public.react_to_proof($1,1)", [ck])).rejects.toThrow("invalid_checkin");
    expect(await call<Reactions>(alice, "select public.react_to_proof($1,1)", [ck])).toEqual({ up: 1, down: 0, mine: 1 });
    expect(await call<Reactions>(carol, "select public.react_to_proof($1,-1)", [ck])).toEqual({ up: 1, down: 1, mine: -1 });
    expect(await call<Reactions>(alice, "select public.react_to_proof($1,-1)", [ck])).toEqual({ up: 0, down: 2, mine: -1 });
    expect(await call<Reactions>(alice, "select public.react_to_proof($1,0)", [ck])).toEqual({ up: 0, down: 1, mine: null });
    await expect(call(alice, "select public.react_to_proof($1,5)", [ck])).rejects.toThrow("invalid_vote");

    const item = (await call<FeedItem[]>(carol, "select public.league_feed($1)", [league])).find((f) => f.checkin_id === ck)!;
    expect(item.reactions).toEqual({ up: 0, down: 1, mine: -1 });
    await expect(as(db, alice, () => db.query("select * from proof_reactions"))).rejects.toThrow(/permission denied/i);
  });
});

describe("host controls", () => {
  it("only the host transfers, only to a member, and the invite link moves", async () => {
    await expect(call(bob, "select public.transfer_league($1,$2)", [league, carol])).rejects.toThrow("not_league_owner");
    await expect(call(alice, "select public.transfer_league($1,$2)", [league, outsider])).rejects.toThrow("invalid_member");
    await expect(call(alice, "select public.transfer_league($1,$2)", [league, alice])).rejects.toThrow("invalid_member");
    await call(alice, "select public.transfer_league($1,$2)", [league, bob]);

    const seen = async (uid: string) =>
      (await as(db, uid, () => db.query("select token from league_invites where league_id=$1 and revoked_at is null", [league]))).rows.length;
    expect([await seen(alice), await seen(bob)]).toEqual([0, 1]);
    await expect(call(alice, "select public.rotate_invite($1)", [league])).rejects.toThrow("not_league_owner");
    expect(typeof await call<string>(bob, "select public.rotate_invite($1)", [league])).toBe("string");
    // Alice stays a member.
    expect((await call<{ habits: unknown[] }>(alice, "select public.league_today($1)", [league])).habits).toHaveLength(2);
  });

  it("deleting needs the host and the league's name, removes everything, and frees the photos", async () => {
    await expect(call(alice, "select public.delete_league($1,'Crew')", [league])).rejects.toThrow("not_league_owner");
    await expect(call(bob, "select public.delete_league($1,'Wrong')", [league])).rejects.toThrow("confirm_mismatch");
    const photos = (await db.query<{ photo_path: string; user_id: string }>(
      "select p.photo_path, p.user_id from checkin_proofs p join checkins c on c.id=p.checkin_id where c.league_id=$1", [league])).rows;
    const res = await call<{ removed_paths: string[] }>(bob, "select public.delete_league($1,' crew ')", [league]);
    expect(res.removed_paths.sort()).toEqual(photos.map((p) => p.photo_path).sort());

    for (const t of ["leagues", "league_members", "league_habits", "checkins", "league_invites"]) {
      const col = t === "leagues" ? "id" : "league_id";
      expect((await db.query(`select 1 from ${t} where ${col} = $1`, [league])).rows, t).toHaveLength(0);
    }
    expect((await db.query("select 1 from proof_reactions")).rows).toHaveLength(0);
    await expect(call(alice, "select public.league_today($1)", [league])).rejects.toThrow("not_a_member");

    // The former host may now remove everyone's files (Alice's included), and nobody else may.
    const alicesFile = photos.find((p) => p.user_id === alice)!.photo_path;
    const del = async (uid: string, path: string) =>
      (await as(db, uid, () => db.query("delete from storage.objects where name = $1", [path]))).affectedRows;
    expect(await del(carol, alicesFile)).toBe(0);
    expect(await del(bob, alicesFile)).toBe(1);
    await call(bob, "select public.forget_deleted_paths($1)", [res.removed_paths]);
    expect((await db.query("select 1 from deleted_proof_paths")).rows).toHaveLength(0);
  });
});
