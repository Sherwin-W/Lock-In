import { randomBytes, randomUUID } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, expect, it } from "vitest";
import { addUser, as, createDb, rpc, uploadProof } from "./harness";

let db: PGlite, ana: string, ben: string, cy: string, league: string, habits: string[];
const call = async <T>(uid: string, sql: string, params: unknown[] = []) => Object.values(await rpc<Record<string, T>>(db, uid, sql, params))[0] as T;
type Proof = { path: string; thumb: string | null; kind: string; duration_ms: number | null; width: number | null };
type Wins = { items: { checkin_id: string; user_id: string; created_at: string; proofs: Proof[] }[]; has_more: boolean };
const wins = (uid: string, who: string | null = null, last?: Wins["items"][number], limit = 24) =>
  call<Wins>(uid, "select league_wins($1,$2,$3,$4,$5)", [league, who, last?.created_at ?? null, last?.checkin_id ?? null, limit]);
async function files(uid: string, ext: "jpg" | "mp4", folder = `${league}/${uid}`) {
  const id = randomUUID(), path = `${folder}/${id}.${ext}`, thumb = `${folder}/${id}-t.jpg`;
  await as(db, uid, () => db.query("insert into storage.objects(bucket_id,name) values ('proofs',$1),('proofs',$2)", [path, thumb]));
  return { path, thumb, hash: randomBytes(32).toString("hex") };
}
const submit = (uid: string, habit: string, media: object) => call<unknown>(uid, "select submit_media_checkin_snapshot($1,$2,$3,null,null)", [league, habit, JSON.stringify(media)]);

beforeAll(async () => {
  db = await createDb();
  ana = await addUser(db, "a@x.com", "Ana"); ben = await addUser(db, "b@x.com", "Ben"); cy = await addUser(db, "c@x.com", "Cy");
  league = await call<string>(ana, "select create_league('L','UTC',$1)", [["A", "B", "C"]]);
  await db.query("insert into league_members(league_id,user_id) values ($1,$2)", [league, ben]);
  await db.query("update league_members set joined_at = now() - interval '30 days'");
  habits = (await db.query<{ id: string }>("select id from league_habits where league_id=$1 order by position", [league])).rows.map((r) => r.id);
});

it("checks in with a photo or a video, and tells the league what each is", async () => {
  await submit(ana, habits[0], { ...await files(ana, "jpg"), width: 1600, height: 1200 });
  await submit(ben, habits[0], { ...await files(ben, "mp4"), duration_ms: 14_900, width: 720, height: 1280 });
  const p = (await wins(ana)).items.map((i) => i.proofs[0]);
  expect(p.map((x) => [x.kind, x.duration_ms, x.width]).sort()).toEqual([["photo", null, 1600], ["video", 14900, 720]]);
  expect(p.every((x) => x.thumb?.endsWith("-t.jpg"))).toBe(true);
});

it("refuses long videos, missing or borrowed files, and reuse", async () => {
  const m = await files(ana, "mp4");
  await expect(submit(ana, habits[1], { ...m, duration_ms: 15_501 })).rejects.toThrow("video_too_long");
  await expect(submit(ana, habits[1], m)).rejects.toThrow("invalid_video");
  await expect(submit(ana, habits[1], { ...m, thumb: null, duration_ms: 1000 })).rejects.toThrow("invalid_photo");
  await expect(submit(ana, habits[1], { ...m, thumb: `${league}/${ana}/${randomUUID()}-t.jpg`, duration_ms: 1000 })).rejects.toThrow("invalid_photo");
  const his = await files(ben, "jpg");
  await expect(submit(ana, habits[1], his)).rejects.toThrow("invalid_photo");
  const used = (await wins(ana, ana)).items[0].proofs[0];
  await expect(submit(ana, habits[1], { path: used.path, thumb: m.thumb, hash: m.hash })).rejects.toThrow("invalid_photo");
  // Not even the old way in can carry a video without its details.
  await expect(call(ana, "select submit_checkin($1,$2,$3,$4,null::timestamp,null)", [league, habits[1], m.path, m.hash])).rejects.toThrow();
  await expect(submit(cy, habits[1], await files(ana, "jpg"))).rejects.toThrow();
  await expect(submit(ana, habits[0], { ...await files(ana, "jpg") })).rejects.toThrow(); // already checked in
});

it("keeps old photos, and undo gives back both files", async () => {
  const old = await uploadProof(db, ana, league);
  await call(ana, "select submit_checkin($1,$2,$3,$4,null::timestamp,null)", [league, habits[1], old.path, old.hash]);
  expect((await wins(ben, ana)).items.map((i) => i.proofs[0])).toContainEqual(expect.objectContaining({ path: old.path, kind: "photo", thumb: null }));
  const m = await files(ana, "mp4");
  await submit(ana, habits[2], { ...m, duration_ms: 3000 });
  const del = (path: string) => as(db, ana, async () => (await db.query("delete from storage.objects where name=$1 returning name", [path])).rows.length);
  expect([await del(m.path), await del(m.thumb)]).toEqual([0, 0]); // in use
  const r = await call<{ removed_paths: string[] }>(ana, "select undo_checkin_snapshot($1,$2,(now() at time zone 'UTC')::date)", [league, habits[2]]);
  expect([...r.removed_paths].sort()).toEqual([m.path, m.thumb].sort());
  expect([await del(m.path), await del(m.thumb)]).toEqual([1, 1]);
});

it("lets only the league see thumbnails, and lists only your own leftovers", async () => {
  const thumb = (await wins(ana, ben)).items[0].proofs[0].thumb;
  const sees = (uid: string) => as(db, uid, async () => (await db.query("select 1 from storage.objects where name=$1", [thumb])).rows.length);
  expect([await sees(ana), await sees(cy)]).toEqual([1, 0]);
  await expect(wins(cy)).rejects.toThrow("not_a_member");
  await db.query("update storage.objects set created_at = now() - interval '2 days'");
  const mine = await call<string[]>(ana, "select abandoned_proofs($1)", [league]);
  expect(mine.length).toBeGreaterThan(0);
  expect(mine.every((p) => p.startsWith(`${league}/${ana}/`))).toBe(true);
  const used = (await wins(ana, ana)).items.flatMap((i) => [i.proofs[0]?.path, i.proofs[0]?.thumb]);
  expect(mine.filter((p) => used.includes(p))).toEqual([]);
});

it("pages through the last 7 days without gaps or repeats, also with equal times", async () => {
  await db.query(`insert into checkins(league_id,user_id,habit_id,checkin_date,created_at) select $1,u,h,current_date - g, date_trunc('hour', now()) - g * interval '1 day'
    from unnest($2::uuid[]) u, unnest($3::uuid[]) h, generate_series(1,9) g`, [league, [ana, ben], habits]);
  const seen: string[] = [];
  for (let last: Wins["items"][number] | undefined, more = true; more;) {
    const page = await wins(ana, null, last, 7);
    seen.push(...page.items.map((i) => i.checkin_id)); more = page.has_more; last = page.items.at(-1);
  }
  const all = (await db.query<{ id: string }>("select id from checkins where league_id=$1 and checkin_date >= (now() at time zone 'UTC')::date - 6 order by created_at desc, id desc", [league])).rows.map((r) => r.id);
  expect(seen).toEqual(all);
  expect((await wins(ana, ben)).items.every((i) => i.user_id === ben)).toBe(true);
});

it("reads a chat up to the message seen, never backwards", async () => {
  const chat = await call<string>(ana, "select league_chat($1)", [league]);
  const m: string[] = [];
  for (const t of ["1", "2", "3"]) m.push((await call<{ id: string }>(ana, "select send_message($1,$2)", [chat, t])).id);
  const unread = async (uid: string) => (await call<{ kind: string; unread: number }[]>(uid, "select my_chats()")).find((c) => c.kind === "league")!.unread;
  expect([await unread(ben), await unread(ana)]).toEqual([3, 0]);
  await call(ben, "select mark_chat_read_to($1,$2)", [chat, m[1]]);
  expect(await unread(ben)).toBe(1);
  await call(ben, "select mark_chat_read_to($1,$2)", [chat, m[0]]);
  expect(await unread(ben)).toBe(1);
  await call(ben, "select mark_chat_read_to($1,$2)", [chat, m[2]]);
  expect(await unread(ben)).toBe(0);
  await expect(call(cy, "select mark_chat_read_to($1,$2)", [chat, m[2]])).rejects.toThrow("invalid_conversation");
  await expect(call(ben, "select mark_chat_read_to($1,$2)", [chat, randomUUID()])).rejects.toThrow("invalid_message");
});
