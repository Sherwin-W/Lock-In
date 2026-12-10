import { randomBytes, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

// Minimal stand-in for the parts of Supabase the migrations rely on
// (auth.users, auth.uid(), the anon/authenticated roles, and the storage
// tables the proof bucket and its policies use). Real Supabase
// provides these; see README for running the same migrations there.
const SHIM = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text,
    raw_user_meta_data jsonb not null default '{}'
  );
  create function auth.uid() returns uuid language sql stable as $$
    select coalesce(
      nullif(current_setting('request.jwt.claim.sub', true), ''),
      (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
    )::uuid
  $$;
  grant usage on schema auth to anon, authenticated;
  grant usage on schema public to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;

  create schema storage;
  create table storage.buckets (
    id text primary key,
    name text not null,
    public boolean not null default false,
    file_size_limit bigint,
    allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name text not null,
    owner uuid default auth.uid(),
    created_at timestamptz not null default now(),
    unique (bucket_id, name)
  );
  alter table storage.objects enable row level security;
  grant usage on schema storage to anon, authenticated;
  grant select, insert, delete on storage.objects to authenticated;
`;

// Pin the clock: tests call setNow(); with nothing set, real time is used.
const CLOCK = `
  create or replace function public.app_now() returns timestamptz
  language sql stable set search_path = '' as $$
    select coalesce(nullif(current_setting('test.now', true), '')::timestamptz, now())
  $$;
`;

export async function createDb(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(SHIM);
  const dir = join(process.cwd(), "supabase", "migrations");
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(join(dir, file), "utf8"));
  }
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
