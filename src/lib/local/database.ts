import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

// Minimal stand-in for the parts of Supabase the migrations rely on
// (auth.users, auth.uid(), the anon/authenticated roles). Real Supabase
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
`;

export async function createDb(dataDir?: string): Promise<PGlite> {
  const db = new PGlite(dataDir);
  await db.exec("create table if not exists public.local_migrations (name text primary key)");
  const initialized = await db.query("select 1 from pg_namespace where nspname = 'auth'");
  if (!initialized.rows.length) await db.exec(SHIM);
  await db.exec(`  create schema if not exists storage;
  create table if not exists storage.buckets (
    id text primary key,
    name text not null,
    public boolean not null default false,
    file_size_limit bigint,
    allowed_mime_types text[]
  );
  create table if not exists storage.objects (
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
`);
  await db.exec("alter table storage.objects add column if not exists local_bytes bytea");
  const dir = join(process.cwd(), "supabase", "migrations");
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    const applied = await db.query("select 1 from public.local_migrations where name = $1", [file]);
    if (!applied.rows.length) {
      await db.transaction(async (tx) => {
        await tx.exec(readFileSync(join(dir, file), "utf8"));
        await tx.query("insert into public.local_migrations (name) values ($1)", [file]);
      });
    }
  }
  return db;
}

