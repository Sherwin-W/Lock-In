import type { PGlite } from "@electric-sql/pglite";
export { createDb } from "../../src/lib/local/database";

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
