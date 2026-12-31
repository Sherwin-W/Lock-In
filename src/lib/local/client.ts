import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { join } from "node:path";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { cookies } from "next/headers";
import { sniffImage } from "@/features/avatar/image-bytes";
import { createDb } from "./database";
import { installPillarBonus } from "./garden";
import { isLocalMode, LOCAL_SESSION_COOKIE } from "./mode";

const globals = globalThis as typeof globalThis & { localLeagueDb?: Promise<PGlite> };

export async function initializeLocalDb(dataDir?: string) {
  const db = await createDb(dataDir);
  await db.exec(`
    create table if not exists auth.local_credentials (
      user_id uuid primary key references auth.users(id),
      email text unique not null,
      salt text not null,
      password_hash text not null
    );
    create table if not exists auth.local_sessions (
      token text primary key,
      user_id uuid not null references auth.users(id),
      expires_at timestamptz not null default now() + interval '7 days'
    );
  `);
  await installPillarBonus(db);
  return db;
}

type CookieStore = {
  get(name: string): { value: string } | undefined;
  set(name: string, value: string, options: { httpOnly: boolean; sameSite: "lax"; path: string; maxAge: number }): unknown;
  delete(name: string): unknown;
};
type LocalUser = { id: string; email: string };
const NO_EMAIL: LocalError = { message: "Email links are unavailable in local test mode.", code: "local_no_email", status: 501 };
type LocalError = { message: string; code?: string; status?: number };
type Result<T> = { data: T | null; error: LocalError | null };

/** An auth failure with the same code Supabase would send, so messages map the same way. */
class LocalAuthError extends Error {
  constructor(message: string, readonly code: string, readonly status = 400) { super(message); }
}

async function result<T>(work: () => Promise<T>): Promise<Result<T>> {
  try {
    return { data: await work(), error: null };
  } catch (error) {
    if (error instanceof LocalAuthError) return { data: null, error: { message: error.message, code: error.code, status: error.status } };
    return { data: null, error: { message: error instanceof Error ? error.message : String(error) } };
  }
}

// The app uses this small subset of the Supabase query API. SQL still runs with
// its authenticated role and actual RLS policies, never as the database owner.
// These tables expose only text/UUID/timestamp columns to the UI.
type LocalRow = Record<string, string | null>;
const TABLES = new Set(["leagues", "profiles", "league_invites"]);
/** Local stand-ins for each bucket's limits and allowed types (see the migrations). */
const BUCKETS: Record<string, { url: string; maxBytes: number; types: Record<string, string> }> = {
  proofs: { url: "/api/local/proof", maxBytes: 5 * 1024 * 1024, types: { jpg: "image/jpeg", mp4: "video/mp4" } },
  avatars: { url: "/api/local/avatar", maxBytes: 512 * 1024, types: { jpg: "image/jpeg", webp: "image/webp" } },
};
type Run = <T>(work: (tx: Transaction) => Promise<T>) => Promise<T>;

function identifier(value: string) {
  if (!/^[a-z_][a-z_0-9]*$/.test(value)) throw new Error("Invalid SQL identifier");
  return `"${value}"`;
}

class LocalQuery<T> implements PromiseLike<Result<T[]>> {
  private columns = "*";
  private filters: string[] = [];
  private values: unknown[] = [];
  private ordering = "";
  private count = "";
  private changes?: Record<string, unknown>;

  constructor(private table: string, private run: Run) {}
  select(columns: string) {
    this.columns = columns.split(",").map((c) => identifier(c.trim())).join(", ");
    return this;
  }
  eq(column: string, value: unknown) {
    this.values.push(value);
    this.filters.push(`${identifier(column)} = $${this.values.length}`);
    return this;
  }
  is(column: string, value: null) {
    if (value !== null) throw new Error("Only IS NULL is supported locally");
    this.filters.push(`${identifier(column)} is null`);
    return this;
  }
  order(column: string, options: { ascending: boolean }) {
    this.ordering = ` order by ${identifier(column)} ${options.ascending ? "asc" : "desc"}`;
    return this;
  }
  limit(count: number) {
    if (!Number.isSafeInteger(count) || count < 0) throw new Error("Invalid limit");
    this.count = ` limit ${count}`;
    return this;
  }
  update(changes: Record<string, unknown>) {
    this.changes = changes;
    return this;
  }
  private execute() {
    return result(() => this.run(async (tx) => {
      const values = [...this.values];
      const where = this.filters.length ? ` where ${this.filters.join(" and ")}` : "";
      let sql = `select ${this.columns} from public.${identifier(this.table)}${where}${this.ordering}${this.count}`;
      if (this.changes) {
        const assignments = Object.entries(this.changes).map(([key, value]) => {
          values.push(value);
          return `${identifier(key)} = $${values.length}`;
        });
        sql = `update public.${identifier(this.table)} set ${assignments.join(", ")}${where}`;
      }
      return (await tx.query<T>(sql, values)).rows;
    }));
  }
  async maybeSingle(): Promise<Result<T>> {
    const response = await this.execute();
    return { ...response, data: response.data?.[0] ?? null };
  }
  then<A = Result<T[]>, B = never>(
    fulfilled?: ((value: Result<T[]>) => A | PromiseLike<A>) | null,
    rejected?: ((reason: unknown) => B | PromiseLike<B>) | null,
  ): PromiseLike<A | B> {
    return this.execute().then(fulfilled, rejected);
  }
}

const procedures: Record<string, { args: string[]; rows?: boolean }> = {
  create_league: { args: ["p_name", "p_time_zone", "p_habits"] },
  preview_invite: { args: ["p_token"], rows: true },
  join_league: { args: ["p_token"] },
  rotate_invite: { args: ["p_league_id"] },
  league_today: { args: ["p_league_id"] },
  league_standings: { args: ["p_league_id"] },
  league_week: { args: ["p_league_id"] },
  league_snapshot: { args: ["p_league_id"] },
  my_stats: { args: ["p_league_id"] },
  my_friends: { args: [] },
  member_stats: { args: ["p_league_id", "p_user_id"] },
  set_habit_pillar: { args: ["p_habit_id", "p_pillar"] },
  set_hexagon_public: { args: ["p_public"] },
  transfer_league: { args: ["p_league_id", "p_new_owner"] },
  delete_league: { args: ["p_league_id", "p_confirm"] },
  forget_deleted_paths: { args: ["p_paths"] },
  set_avatar: { args: ["p_path"] },
  visible_avatars: { args: [] },
  react_to_proof: { args: ["p_checkin_id", "p_vote"] },
  leave_league: { args: ["p_league_id"] },
  remove_member: { args: ["p_league_id", "p_user_id"] },
  rename_league: { args: ["p_league_id", "p_name"] },
  add_habit: { args: ["p_league_id", "p_label"] },
  rename_habit: { args: ["p_habit_id", "p_label"] },
  retire_habit: { args: ["p_habit_id"] },
  set_checkin_caption: { args: ["p_checkin_id", "p_caption"] },
  set_rest_day: { args: ["p_league_id", "p_date", "p_rest"] },
  toggle_proof_emoji: { args: ["p_checkin_id", "p_emoji"] },
  my_activity: { args: [] },
  mark_activity_seen: { args: [] },
  my_calendar: { args: ["p_league_id", "p_month"] },
  my_week_recap: { args: ["p_league_id"] },
  save_reminders: { args: ["p_endpoint", "p_p256dh", "p_auth", "p_time_zone", "p_remind_at", "p_last_call"] },
  my_reminders: { args: ["p_endpoint"] },
  garden_state: { args: ["p_league_id"] },
  visit_garden: { args: ["p_league_id"] },
  care_for_pet: { args: ["p_league_id", "p_pet", "p_action", "p_action_id"] },
  finish_garden_intro: { args: [] },
  league_chat: { args: ["p_league_id"] },
  open_dm: { args: ["p_user_id"] },
  get_messages: { args: ["p_conversation_id", "p_before", "p_limit"] },
  send_message: { args: ["p_conversation_id", "p_body"] },
  delete_message: { args: ["p_message_id"] },
  mark_chat_read: { args: ["p_conversation_id"] },
  mark_chat_read_to: { args: ["p_conversation_id", "p_message_id"] },
  my_chats: { args: [] },
  block_user: { args: ["p_user_id", "p_block"] },
  report_message: { args: ["p_message_id", "p_reason"] },
  set_message_push: { args: ["p_endpoint", "p_p256dh", "p_auth", "p_time_zone", "p_on"] },
  chat_landing: { args: ["p_conversation_id"] },
  task_bank: { args: [] },

  league_social: { args: ["p_league_id"] },
  send_cheer: { args: ["p_league_id", "p_recipient_id"] },
  make_plan: { args: ["p_league_id", "p_habit_id", "p_local_time"] },
  respond_to_plan: { args: ["p_plan_id", "p_join"] },
  cancel_plan: { args: ["p_plan_id"] },

  submit_checkin: { args: ["p_league_id", "p_habit_id", "p_photo_path", "p_photo_hash", "p_taken_local", "p_taken_offset_min"] },
  submit_checkin_snapshot: { args: ["p_league_id", "p_habit_id", "p_photo_path", "p_photo_hash", "p_taken_local", "p_taken_offset_min"] },
  submit_media_checkin_snapshot: { args: ["p_league_id", "p_habit_id", "p_media", "p_taken_local", "p_taken_offset_min"] },
  abandoned_proofs: { args: ["p_league_id"] },
  league_wins: { args: ["p_league_id", "p_user_id", "p_before", "p_before_id", "p_limit"] },
  undo_checkin: { args: ["p_league_id", "p_habit_id", "p_date"] },
  undo_checkin_snapshot: { args: ["p_league_id", "p_habit_id", "p_date"] },
  league_feed: { args: ["p_league_id"] },
  challenge_checkin: { args: ["p_checkin_id"] },
  cast_vote: { args: ["p_challenge_id", "p_legit"] },
  appeal_checkin: { args: ["p_checkin_id", "p_photo_path", "p_photo_hash", "p_taken_local", "p_taken_offset_min", "p_note"] },

};

export async function localClient(db: PGlite, store: CookieStore) {
  let token = store.get(LOCAL_SESSION_COOKIE)?.value;
  let user: LocalUser | null = token ? (await db.query<LocalUser>(
    `select u.id, u.email from auth.users u join auth.local_sessions s on s.user_id = u.id
     where s.token = $1 and s.expires_at > now()`, [token],
  )).rows[0] ?? null : null;

  // Transactions serialize concurrent requests and scope the identity to the
  // transaction, so one browser's session cannot leak into another request.
  const run: Run = (work) => db.transaction(async (tx) => {
    await tx.exec(`set local role ${user ? "authenticated" : "anon"}`);
    await tx.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify(user ? { sub: user.id, role: "authenticated" } : {}),
    ]);
    return work(tx);
  });

  async function startSession(account: LocalUser) {
    const session = randomBytes(32).toString("hex");
    await db.query("insert into auth.local_sessions(token, user_id) values ($1, $2)", [session, account.id]);
    store.set(LOCAL_SESSION_COOKIE, session, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 604800 });
    token = session;
    user = account;
    return { user: account, session: { access_token: session } };
  }

  return {
    auth: {
      async getUser() { return { data: { user }, error: null }; },
      async signUp(input: { email: string; password: string; options: { data: { display_name: string }; emailRedirectTo?: string } }) {
        return result(async () => {
          const email = input.email.trim().toLowerCase();
          const salt = randomBytes(16).toString("hex");
          const hash = scryptSync(input.password, salt, 64).toString("hex");
          const account = await db.transaction(async (tx) => {
            if ((await tx.query("select 1 from auth.local_credentials where email = $1", [email])).rows.length) {
              throw new LocalAuthError("An account with this email already exists locally.", "user_already_exists", 422);
            }
            const { rows } = await tx.query<LocalUser>(
              "insert into auth.users(email, raw_user_meta_data) values ($1, $2) returning id, email",
              [email, JSON.stringify(input.options.data)],
            );
            await tx.query("insert into auth.local_credentials values ($1, $2, $3, $4)", [rows[0].id, email, salt, hash]);
            return rows[0];
          });
          return startSession(account);
        });
      },
      async signInWithPassword(input: { email: string; password: string }) {
        return result(async () => {
          const { rows } = await db.query<{ user_id: string; email: string; salt: string; password_hash: string }>(
            "select * from auth.local_credentials where email = $1", [input.email.trim().toLowerCase()],
          );
          const account = rows[0];
          if (!account || !timingSafeEqual(scryptSync(input.password, account.salt, 64), Buffer.from(account.password_hash, "hex"))) {
            throw new LocalAuthError("Email or password is incorrect.", "invalid_credentials");
          }
          return startSession({ id: account.user_id, email: account.email });
        });
      },
      async signOut() {
        if (token) await db.query("delete from auth.local_sessions where token = $1", [token]);
        store.delete(LOCAL_SESSION_COOKIE);
        user = null;
        return { error: null };
      },
      async exchangeCodeForSession(code: string) {
        void code;
        return { error: NO_EMAIL };
      },
      // Local mode sends no email, so email-based flows report that plainly.
      async resend(input: unknown) { void input; return { data: null, error: NO_EMAIL }; },
      async resetPasswordForEmail(email: string, options?: unknown) { void email; void options; return { data: null, error: NO_EMAIL }; },
      async verifyOtp(input: unknown) { void input; return { data: { user: null, session: null }, error: NO_EMAIL }; },
      async updateUser(input: { password?: string }) {
        return result(async () => {
          if (!user) throw new LocalAuthError("Sign in first.", "session_not_found", 403);
          if (!input.password || input.password.length < 8) throw new LocalAuthError("Use at least 8 characters.", "weak_password", 422);
          const salt = randomBytes(16).toString("hex");
          const hash = scryptSync(input.password, salt, 64).toString("hex");
          await db.query("update auth.local_credentials set salt = $2, password_hash = $3 where user_id = $1", [user.id, salt, hash]);
          return { user };
        });
      },
    },
    // Local bytes live with the metadata, under the same real Storage RLS.
    // URLs are session-protected on every read rather than bearer-token signed.
    storage: {
      from(bucket: string) {
        const rules = BUCKETS[bucket];
        if (!rules) throw new Error("Unsupported local bucket");
        const typeOf = (path: string) => rules.types[path.split(".").pop() ?? ""];
        return {
          async upload(path: string, file: Blob, options: { contentType: string; upsert: boolean }) {
            return result(async () => {
              if (options.upsert || options.contentType !== typeOf(path) || file.type !== options.contentType
                  || !file.size || file.size > rules.maxBytes) throw new Error("invalid_photo");
              const bytes = new Uint8Array(await file.arrayBuffer());
              const real = String.fromCharCode(...bytes.subarray(4, 8)) === "ftyp" && file.type === "video/mp4" ? "video/mp4" : `image/${sniffImage(bytes)}`;
              if (real !== file.type) throw new Error("invalid_photo");
              await run(tx => tx.query("insert into storage.objects(bucket_id,name,local_bytes) values ($1,$2,$3)", [bucket,path,bytes]));
              return { path };
            });
          },
          // Locally the address is a route that checks your session again; storage's
          // own rules are asked first, as Supabase does.
          async createSignedUploadUrl(path: string) {
            return result(() => run(async (tx) => {
              const ok = bucket === "proofs" && (await tx.query<{ ok: boolean }>("select public.proof_can_upload($1) as ok", [path])).rows[0].ok;
              if (!ok) throw new Error("not_allowed");
              return { path, token: "local", signedUrl: `/api/local/upload?path=${encodeURIComponent(path)}` };
            }));
          },
          async remove(paths: string[]) {
            return result(() => run(async tx => (await tx.query<{ name: string }>(
              "delete from storage.objects where bucket_id=$1 and name=any($2::text[]) returning name", [bucket,paths],
            )).rows));
          },
          async createSignedUrls(paths: string[], expiresIn: number) {
            void expiresIn;
            return result(() => run(async tx => (await tx.query<{ name: string }>(
              "select name from storage.objects where bucket_id=$1 and name=any($2::text[])", [bucket,paths],
            )).rows.map(row => ({ path: row.name, signedUrl: `${rules.url}?path=` + encodeURIComponent(row.name) }))));
          },
          async download(path: string) {
            return result(() => run(async tx => {
              const row = (await tx.query<{ local_bytes: Uint8Array | null }>(
                "select local_bytes from storage.objects where bucket_id=$1 and name=$2", [bucket,path],
              )).rows[0];
              if (!row?.local_bytes) throw new Error("not_found");
              return new Blob([new Uint8Array(row.local_bytes)], { type: typeOf(path) });
            }));
          },
        };
      },
    },
    from(table: string) {
      if (!TABLES.has(table)) throw new Error("Unsupported local table");
      return new LocalQuery<LocalRow>(table, run);
    },
    async rpc(name: string, args: Record<string, unknown>) {
      return result(() => run(async (tx) => {
        const procedure = procedures[name];
        if (!procedure) throw new Error("Unsupported local procedure");
        const values = procedure.args.map((key) => args[key]);
        const call = `public.${identifier(name)}(${values.map((_, i) => `$${i + 1}`).join(", ")})`;
        const { rows } = await tx.query<{ value: unknown }>(procedure.rows ? `select * from ${call}` : `select ${call} as value`, values);
        return procedure.rows ? rows : rows[0].value;
      }));
    },
  };
}

export async function getLocalDb() {
  if (!isLocalMode()) throw new Error("Local test mode is only available during development.");
  globals.localLeagueDb ??= initializeLocalDb(join(process.cwd(), ".local-data"));
  return globals.localLeagueDb;
}

export async function createLocalClient() {
  return localClient(await getLocalDb(), await cookies());
}
