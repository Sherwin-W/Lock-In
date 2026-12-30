import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { initializeLocalDb, localClient } from "@/lib/local/client";
import { LOCAL_SESSION_COOKIE } from "@/lib/local/mode";
import { prepareDemo } from "@/lib/local/demo";
import { loadAvatars, removeAvatar, saveAvatar } from "@/lib/avatars";
import { addUser, as } from "./harness";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));

/** Smallest thing cleanAvatar() accepts: a square WebP frame header. */
const picture = (edge = 200) => new Uint8Array([
  ...Buffer.from("RIFF"), 24, 0, 0, 0, ...Buffer.from("WEBPVP8 "), 12, 0, 0, 0,
  0x10, 0, 0, 0x9d, 0x01, 0x2a, edge & 255, edge >> 8, edge & 255, edge >> 8, 1, 2]);

let db: PGlite;
let alex: string, sam: string, olly: string;
type Client = Parameters<typeof loadAvatars>[0];
const client = async (id: string) => {
  const token = randomUUID();
  await db.query("insert into auth.local_sessions(token,user_id) values ($1,$2)", [token, id]);
  return await localClient(db, { get: (n) => n === LOCAL_SESSION_COOKIE ? { value: token } : undefined, set() {}, delete() {} }) as unknown as Client;
};
const files = async (id: string) => (await db.query<{ name: string }>(
  "select name from storage.objects where bucket_id='avatars' and name like $1", [`${id}/%`])).rows.map((r) => r.name);
const current = async (id: string) =>
  (await db.query<{ avatar_path: string | null }>("select avatar_path from profiles where id=$1", [id])).rows[0].avatar_path;
const save = async (id: string, edge?: number) => {
  const res = await saveAvatar(await client(id), id, picture(edge));
  if (!res.ok) throw new Error(res.error);
  return res.data.path;
};

beforeAll(async () => {
  db = await initializeLocalDb();
  ({ alex, sam } = await prepareDemo(db)); // friends through the sample league
  olly = await addUser(db, "olly@example.com", "Olly"); // knows nobody
});
afterAll(async () => { await db?.close(); });
beforeEach(async () => {
  await db.exec("update profiles set avatar_path = null; delete from storage.objects where bucket_id = 'avatars'");
});

describe("saving", () => {
  it("uploads, replaces with a new address, and clears the old file", async () => {
    const first = await save(alex);
    expect(first).toMatch(new RegExp(`^${alex}/[0-9a-f-]{36}\\.webp$`));
    const second = await save(alex);
    expect(second).not.toBe(first);
    expect(await current(alex)).toBe(second);
    expect(await files(alex)).toEqual([second]);
  });

  it("removes the picture and its file", async () => {
    await save(alex);
    expect(await removeAvatar(await client(alex))).toEqual({ ok: true, data: null });
    expect(await current(alex)).toBeNull();
    expect(await files(alex)).toEqual([]);
    expect(await loadAvatars(await client(sam))).toEqual({});
  });

  it("refuses files that aren't a small square photo", async () => {
    const kept = await save(alex);
    for (const bad of [picture(513), new TextEncoder().encode("<svg onload='alert(1)'/>"), new Uint8Array()]) {
      expect((await saveAvatar(await client(alex), alex, bad)).ok).toBe(false);
    }
    expect(await files(alex)).toEqual([kept]);
  });

  it("keeps the current picture when the upload or the switch fails", async () => {
    const kept = await save(alex);
    const real = await client(alex);
    const noUpload = { ...real, storage: { from: () => ({ upload: async () => ({ data: null, error: { message: "down" } }) }) } } as unknown as Client;
    const noSwitch = { ...real, rpc: async () => ({ data: null, error: { message: "down" } }) } as unknown as Client;
    for (const broken of [noUpload, noSwitch]) {
      expect((await saveAvatar(broken, alex, picture())).ok).toBe(false);
      expect(await current(alex)).toBe(kept);
      expect(await files(alex)).toEqual([kept]);
    }
  });

  it("does not delete the new file when only the reply was lost", async () => {
    const real = await client(alex);
    const lostReply = { ...real, rpc: async (name: string, args: Record<string, unknown>) => {
      await (real.rpc as (n: string, a: unknown) => PromiseLike<unknown>)(name, args);
      return { data: null, error: { message: "connection reset" } };
    } } as unknown as Client;
    await saveAvatar(lostReply, alex, picture());
    expect(await files(alex)).toEqual([await current(alex)]);
  });

  it("sweeps up old leftovers but not an upload in progress on another device", async () => {
    const [stale, fresh] = [0, 1].map(() => `${alex}/${randomUUID()}.webp`);
    await db.query(`insert into storage.objects(bucket_id,name,created_at) values
      ('avatars',$1,now()-interval '1 hour'),('avatars',$2,now())`, [stale, fresh]);
    const mine = await save(alex);
    expect((await files(alex)).sort()).toEqual([fresh, mine].sort());
  });
});

describe("who can see and change pictures", () => {
  it("shows them to league members only", async () => {
    const [a, s, o] = [await save(alex), await save(sam), await save(olly)];
    const seen = async (id: string) => Object.fromEntries(Object.entries((await loadAvatars(await client(id)))!).map(([k, v]) => [k, v.path]));
    expect(await seen(alex)).toEqual({ [alex]: a, [sam]: s });
    expect(await seen(sam)).toEqual({ [alex]: a, [sam]: s });
    expect(await seen(olly)).toEqual({ [olly]: o });
    expect((await (await client(sam)).storage.from("avatars").download(a)).error).toBeNull();
    expect((await (await client(olly)).storage.from("avatars").download(a)).error).not.toBeNull();
    expect((await (await client(olly)).storage.from("avatars").createSignedUrls([a], 60)).data).toEqual([]);
  });

  it("hides a file nobody is using as their picture, even from friends", async () => {
    const unused = `${alex}/${randomUUID()}.webp`;
    await db.query("insert into storage.objects(bucket_id,name) values ('avatars',$1)", [unused]);
    const read = (id: string) => as(db, id, async () => (await db.query("select 1 from storage.objects where name=$1", [unused])).rows.length);
    expect([await read(alex), await read(sam)]).toEqual([1, 0]);
  });

  it("only lets you add, use and delete your own", async () => {
    const theirs = await save(sam);
    const run = (sql: string, params: unknown[]) => as(db, alex, () => db.query(sql, params));
    for (const name of [`${sam}/${randomUUID()}.webp`, `${alex}/../${sam}/x.webp`, `${alex}/${randomUUID()}.svg`, `${randomUUID()}.webp`]) {
      await expect(run("insert into storage.objects(bucket_id,name) values ('avatars',$1)", [name]), name).rejects.toThrow(/row-level security/);
    }
    expect((await run("delete from storage.objects where name=$1 returning name", [theirs])).rows).toEqual([]);
    await expect(run("select public.set_avatar($1)", [theirs])).rejects.toThrow("invalid_avatar");
    await expect(run("select public.set_avatar($1)", [`${alex}/${randomUUID()}.webp`])).rejects.toThrow("invalid_avatar"); // never uploaded
    await expect(run("update profiles set avatar_path=$1 where id=auth.uid()", [theirs])).rejects.toThrow(/permission denied/);
    expect(await current(sam)).toBe(theirs);
  });

  it("won't delete the picture in use, and shuts out signed-out callers", async () => {
    const mine = await save(alex);
    expect((await as(db, alex, () => db.query("delete from storage.objects where name=$1 returning name", [mine]))).rows).toEqual([]);
    for (const call of ["visible_avatars()", "set_avatar(null)"]) {
      await expect(as(db, null, () => db.query(`select public.${call}`))).rejects.toThrow(/permission denied/);
    }
    await expect(as(db, alex, () => db.query("select public.shares_league($1)", [sam]))).rejects.toThrow(/permission denied/);
  });

  it("still lets people rename themselves, and never fails a page when pictures can't load", async () => {
    await save(alex);
    await as(db, alex, () => db.query("update profiles set display_name='Alex' where id=auth.uid()"));
    const before = { rpc: async () => ({ data: null, error: { message: "Could not find the function" } }) } as unknown as Client;
    expect(await loadAvatars(before)).toBeNull(); // e.g. the migration isn't applied yet
  });
});
