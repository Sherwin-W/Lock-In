import { randomBytes, randomUUID } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";

import { createDb as createLocalDb } from "../../src/lib/local/database";

// Pin the clock: tests call setNow(); with nothing set, real time is used.
const CLOCK = `
  create or replace function public.app_now() returns timestamptz
  language sql stable set search_path = '' as $$
    select coalesce(nullif(current_setting('test.now', true), '')::timestamptz, now())
  $$;
`;

export async function createDb(): Promise<PGlite> {
  const db = await createLocalDb();
  await db.exec(CLOCK);
  return db;
}

/** Pin app_now() to an ISO timestamp (null = real time). */
export async function setNow(db: PGlite, iso: string | null) {
  await db.query("select set_config('test.now', $1, false)", [iso ?? ""]);
}

export async function addUser(db: PGlite, email: string, displayName?: string) {
  const meta = displayName ? { display_name: displayName } : {};
  const res = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify(meta)],
  );
  return res.rows[0].id;
}

/** Run `fn` as an authenticated session for `userId` (or anon when null). */
export async function as<T>(
  db: PGlite,
  userId: string | null,
  fn: () => Promise<T>,
): Promise<T> {
  await db.exec(`set role ${userId ? "authenticated" : "anon"}`);
  if (userId) {
    await db.query("select set_config('request.jwt.claims', $1, false)", [
      JSON.stringify({ sub: userId, role: "authenticated" }),
    ]);
  }
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
    await db.exec("select set_config('request.jwt.claims', '', false)");
  }
}

export async function rpc<T = unknown>(
  db: PGlite,
  userId: string | null,
  sql: string,
  params: unknown[] = [],
): Promise<T> {
  return as(db, userId, async () => (await db.query(sql, params)).rows[0] as T);
}

/** Upload a stand-in proof photo into the user's folder (through storage RLS). */
export async function uploadProof(db: PGlite, userId: string, leagueId: string) {
  const path = `${leagueId}/${userId}/${randomUUID()}.jpg`;
  await as(db, userId, () =>
    db.query("insert into storage.objects (bucket_id, name) values ('proofs', $1)", [path]),
  );
  return { path, hash: randomBytes(32).toString("hex") };
}
