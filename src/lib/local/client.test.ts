import { randomBytes, randomUUID } from "node:crypto";
import { samplePhoto } from "./sample-photo";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { initializeLocalDb, localClient } from "./client";
import { prepareDemo } from "./demo";
import { isLocalMode, LOCAL_SESSION_COOKIE } from "./mode";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));

function cookieStore() {
  const values = new Map<string, string>();
  return {
    get: (name: string) => values.has(name) ? { value: values.get(name)! } : undefined,
    set: (name: string, value: string) => { values.set(name, value); },
    delete: (name: string) => { values.delete(name); },
  };
}

let db: PGlite;
let directory: string;
beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "habit-league-test-"));
  db = await initializeLocalDb(directory);
});
afterAll(async () => {
  await db?.close();
  await rm(directory, { recursive: true, force: true });
});

it("requires explicit development opt-in", () => {
  try {
    vi.stubEnv("LOCAL_DEMO", "true");
    vi.stubEnv("NODE_ENV", "production");
    expect(isLocalMode()).toBe(false);
    vi.stubEnv("NODE_ENV", "development");
    expect(isLocalMode()).toBe(true);
    vi.stubEnv("LOCAL_DEMO", "false");
    expect(isLocalMode()).toBe(false);
  } finally {
    vi.unstubAllEnvs();
  }
});

it("persists accounts, rejects wrong passwords and duplicate signup, and revokes sessions", async () => {
  const store = cookieStore();
  const client = await localClient(db, store);
  const input = { email: "Alice@example.com", password: "test-password", options: { data: { display_name: "Alice" } } };
  expect((await client.auth.signUp(input)).error).toBeNull();
  expect((await client.auth.signUp(input)).error?.message).toContain("already exists");
  const oldToken = store.get(LOCAL_SESSION_COOKIE)!.value;
  await client.auth.signOut();
  expect(store.get(LOCAL_SESSION_COOKIE)).toBeUndefined();
  store.set(LOCAL_SESSION_COOKIE, oldToken);
  expect((await (await localClient(db, store)).auth.getUser()).data.user).toBeNull();
  expect((await client.auth.signInWithPassword({ email: input.email, password: "wrong" })).error).not.toBeNull();
  expect((await client.auth.signInWithPassword(input)).error).toBeNull();
  await db.close();
  db = await initializeLocalDb(directory);
  expect((await (await localClient(db, store)).auth.getUser()).data.user?.email).toBe("alice@example.com");
});

it("keeps concurrent users isolated while exercising invites, check-ins, and profile edits", async () => {
  const alice = await localClient(db, cookieStore());
  await alice.auth.signInWithPassword({ email: "alice@example.com", password: "test-password" });
  const bob = await localClient(db, cookieStore());
  await bob.auth.signUp({ email: "bob@example.com", password: "test-password", options: { data: { display_name: "Bob" } } });
  const league = await alice.rpc("create_league", { p_name: "Local test", p_time_zone: "UTC", p_habits: ["Gym"] });
  expect(league.error).toBeNull();
  const id = league.data as string;
  const [own, hidden] = await Promise.all([
    alice.from("leagues").select("id, name").eq("id", id).maybeSingle(),
    bob.from("leagues").select("id, name").eq("id", id).maybeSingle(),
  ]);
  expect(own.data?.name).toBe("Local test");
  expect(hidden.data).toBeNull();
  expect((await bob.rpc("league_today", { p_league_id: id })).error?.message).toBe("not_a_member");
  const invite = await alice.from("league_invites").select("token").eq("league_id", id).is("revoked_at", null).order("created_at", { ascending: false }).limit(1).maybeSingle();
  const token = invite.data!.token;
  expect((await bob.rpc("preview_invite", { p_token: token })).data).toEqual([
    { league_id: id, league_name: "Local test", already_member: false },
  ]);
  expect((await bob.rpc("join_league", { p_token: token })).data).toBe(id);
  const today = (await bob.rpc("league_today", { p_league_id: id })).data as { habits: { habit_id: string }[] };
  const bobId = (await bob.auth.getUser()).data.user!.id;
  const path = `${id}/${bobId}/${randomUUID()}.jpg`;
  const bytes = new Uint8Array(await samplePhoto());
  const photo = new Blob([bytes], { type: "image/jpeg" });
  expect((await bob.storage.from("proofs").upload(path, photo, {contentType:"image/jpeg",upsert:false})).error).toBeNull();
  const args = { p_league_id: id, p_habit_id: today.habits[0].habit_id, p_photo_path:path,
    p_photo_hash:randomBytes(32).toString("hex"),p_taken_local:new Date().toISOString().slice(0,19),p_taken_offset_min:0 };
  const checks = await Promise.all([bob.rpc("submit_checkin", args), bob.rpc("submit_checkin", args)]);
  expect(checks.filter(r => !r.error)).toHaveLength(1);
  expect(checks.find(r => !r.error)?.data).toMatchObject({points:1});
  expect((await alice.storage.from("proofs").download(path)).data?.size).toBe(bytes.length);
  // Evidence cannot be erased while the check-in references it.
  expect((await bob.storage.from("proofs").remove([path])).data).toEqual([]);
  expect((await alice.rpc("league_today", { p_league_id: id })).data).toMatchObject({ points: 0 });
  expect((await alice.rpc("league_standings", { p_league_id: id })).data).toMatchObject({ rows: [
    { display_name: "Bob", points: 1 }, { display_name: "Alice", points: 0 },
  ] });
  expect((await bob.rpc("undo_checkin", {p_league_id:id,p_habit_id:today.habits[0].habit_id,p_date:new Date().toISOString().slice(0,10)})).data).toMatchObject({ points: 0 });
  expect((await bob.storage.from("proofs").remove([path])).data).toHaveLength(1);
  expect((await bob.storage.from("proofs").download(path)).error).not.toBeNull();
  expect((await bob.from("profiles").update({ display_name: "Bobby" }).eq("id", bobId)).error).toBeNull();
  expect((await bob.from("profiles").select("display_name").maybeSingle()).data?.display_name).toBe("Bobby");
  expect((await bob.rpc("rotate_invite", { p_league_id: id })).error?.message).toBe("not_league_owner");
  expect((await alice.rpc("rotate_invite", { p_league_id: id })).error).toBeNull();
  const carol = await localClient(db, cookieStore());
  await carol.auth.signUp({ email: "carol@example.com", password: "test-password", options: { data: { display_name: "Carol" } } });
  expect((await carol.rpc("preview_invite", { p_token: token })).data).toEqual([]);
  expect((await carol.rpc("join_league", { p_token: token })).error?.message).toBe("invalid_invite");
});


it("seeds demo friends only once without modifying existing accounts or creating future wins", async () => {
  const first = await prepareDemo(db);
  const repeated = await prepareDemo(db);
  expect(repeated).toEqual(first);
  expect((await db.query("select 1 from auth.users where email = 'alice@example.com'")).rows).toHaveLength(1);
  expect((await db.query("select 1 from league_members where league_id=$1", [first.league])).rows).toHaveLength(2);
  const future = await db.query("select 1 from checkins where league_id=$1 and checkin_date > public.local_date(now(),'America/Los_Angeles')", [first.league]);
  expect(future.rows).toHaveLength(0);
  const demoStore = cookieStore();
  const token = "test-demo-session";
  await db.query("insert into auth.local_sessions(token,user_id) values ($1,$2)", [token,first.alex]);
  demoStore.set(LOCAL_SESSION_COOKIE, token);
  const demo = await localClient(db,demoStore);
  const snapshot = await demo.rpc("league_snapshot", { p_league_id: first.league });
  expect(snapshot.error).toBeNull();
  expect(snapshot.data).toMatchObject({ today: { points: 0 }, week: { habit_count: 3, best_points: 15 } });
});


it("persists private photos, enforces membership and ownership, and rejects revoked sessions", async () => {
  const store = cookieStore();
  let alice = await localClient(db,store);
  await alice.auth.signInWithPassword({email:"alice@example.com",password:"test-password"});
  const aliceId = (await alice.auth.getUser()).data.user!.id;
  const {data:league} = await alice.rpc("create_league",{p_name:"Private photos",p_time_zone:"UTC",p_habits:["Walk"]});
  const path = `${league}/${aliceId}/${randomUUID()}.jpg`;
  const bytes = new Uint8Array(await samplePhoto());
  const photo = new Blob([bytes],{type:"image/jpeg"});
  const options = {contentType:"image/jpeg",upsert:false};
  expect((await alice.storage.from("proofs").upload(path,photo,options)).error).toBeNull();
  await db.close(); db = await initializeLocalDb(directory);
  alice = await localClient(db,store);
  const restored = await alice.storage.from("proofs").download(path);
  expect(new Uint8Array(await restored.data!.arrayBuffer())).toEqual(bytes);
  const bob = await localClient(db,cookieStore());
  await bob.auth.signInWithPassword({email:"bob@example.com",password:"test-password"});
  expect((await bob.storage.from("proofs").download(path)).error).not.toBeNull();
  expect((await bob.storage.from("proofs").createSignedUrls([path],3600)).data).toEqual([]);
  expect((await bob.storage.from("proofs").upload(path,photo,options)).error).not.toBeNull();
  expect((await alice.storage.from("proofs").upload("../outside.jpg",photo,options)).error).not.toBeNull();
  expect((await alice.storage.from("proofs").upload(path,new Blob(["not jpeg"],{type:"image/jpeg"}),options)).error).not.toBeNull();
  const token = store.get(LOCAL_SESSION_COOKIE)!.value;
  await alice.auth.signOut(); store.set(LOCAL_SESSION_COOKIE,token);
  const revoked = await localClient(db,store);
  expect((await revoked.storage.from("proofs").download(path)).error).not.toBeNull();
  expect((await revoked.storage.from("proofs").upload(path,photo,options)).error).not.toBeNull();
});
