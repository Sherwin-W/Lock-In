import type { PGlite, Transaction } from "@electric-sql/pglite";
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { readImageSize } from "@/features/avatar/image-bytes";
import { blobSource, readMp4 } from "@/features/media/mp4";
import type { DemoData } from "./demo";

// Demo pictures and clips, drawn by scripts/demo-media.py.
const PHOTOS = ["run", "book", "sketch", "trail", "weights", "bowl", "lake", "hills"];
const CLIPS = ["clip-run", "clip-lake", "clip-sketch"];
const NAMES = ["Maya", "Jordan", "Priya", "Mateo", "Kai", "Noor", "Theo", "Lena", "Ravi", "Zoe"];
const ZONE = "America/Los_Angeles";

type Media = { ext: "jpg" | "mp4"; bytes: Buffer; thumb: Buffer; width: number; height: number; ms: number | null };
const loaded = new Map<string, Promise<Media>>();
function media(name: string) {
  let m = loaded.get(name);
  if (!m) loaded.set(name, m = (async () => {
    const dir = join(process.cwd(), "src/lib/local/fixtures"), ext = name.startsWith("clip-") ? "mp4" as const : "jpg" as const;
    const [bytes, thumb] = await Promise.all([readFile(join(dir, `${name}.${ext}`)), readFile(join(dir, `${name}-t.jpg`))]);
    if (ext === "jpg") return { ext, bytes, thumb, ...readImageSize(bytes)!, ms: null };
    const v = (await readMp4(blobSource(new Blob([new Uint8Array(bytes)]))))!;
    return { ext, bytes, thumb, width: v.width, height: v.height, ms: v.durationMs };
  })());
  return m;
}

async function attach(tx: Transaction, league: string, c: { id: string; user_id: string; created_at: Date }, name: string) {
  const m = await media(name), base = `${league}/${c.user_id}/${randomUUID()}`;
  const path = `${base}.${m.ext}`, thumb = `${base}-t.jpg`;
  await tx.query("insert into storage.objects(bucket_id,name,local_bytes) values ('proofs',$1,$2),('proofs',$3,$4)", [path, m.bytes, thumb, m.thumb]);
  await tx.query(`insert into checkin_proofs(checkin_id,user_id,round,photo_path,photo_hash,taken_at,created_at,thumb_path,duration_ms,width,height)
    values ($1,$2,1,$3,$4,$5,$5,$6,$7,$8,$9)`,
  [c.id, c.user_id, path, createHash("sha256").update(path).digest("hex"), c.created_at, thumb, m.ms, m.width, m.height]);
}

/** Once: photos and clips for the sample league's recent wins. One stays bare, like a win from before photos. */
export async function prepareSocial(db: PGlite, demo: DemoData) {
  await db.exec("create table if not exists auth.local_social (key text primary key, league uuid)");
  await db.transaction(async (tx) => {
    const first = await tx.query("insert into auth.local_social(key,league) values ('media',$1) on conflict do nothing returning key", [demo.league]);
    if (!first.rows.length) return;
    // Recent days that the calendar week leaves empty: something to look at on a Monday too.
    await tx.query(`insert into checkins(league_id,user_id,habit_id,checkin_date,created_at)
      select $1, p.id, h.id, d.day, least(now(), (d.day + time '08:00' + h.position * interval '3 hours') at time zone '${ZONE}')
      from unnest($2::uuid[]) p(id), league_habits h, (select local_date(now(),'${ZONE}') - g as day from generate_series(2,5) g) d
      where h.league_id=$1 and d.day < week_start(local_date(now(),'${ZONE}'))
        and not exists (select 1 from checkins c where c.habit_id=h.id and c.user_id=p.id and c.checkin_date=d.day)`, [demo.league, [demo.alex, demo.sam]]);
    const recent = await tx.query<{ id: string; user_id: string; created_at: Date }>(`select c.id, c.user_id, c.created_at from checkins c
      where c.league_id=$1 and c.checkin_date >= local_date(now(),'${ZONE}') - 6
        and not exists (select 1 from checkin_proofs p where p.checkin_id=c.id) order by c.created_at desc, c.id`, [demo.league]);
    const names = [CLIPS[0], ...PHOTOS.slice(0, 4), CLIPS[1], ...PHOTOS.slice(4), CLIPS[2]];
    for (const [i, c] of recent.rows.entries()) if (i !== 3) await attach(tx, demo.league, c, names[i % names.length]);
  });
}

/** A separate, busy league for scrolling, paging and speed: 12 people and about 90 wins. Made once. */
export async function bigLeague(db: PGlite, demo: DemoData): Promise<string> {
  await prepareSocial(db, demo);
  const made = await db.query<{ league: string }>("select league from auth.local_social where key='big'");
  if (made.rows[0]) return made.rows[0].league;
  return db.transaction(async (tx) => {
    const as = (id: string) => tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: id })]);
    const people = (await tx.query<{ id: string }>(`insert into auth.users(email, raw_user_meta_data)
      select lower(n) || '-big@habit-league.demo', jsonb_build_object('display_name', n) from unnest($1::text[]) n returning id`, [NAMES])).rows.map((r) => r.id);
    await as(demo.alex);
    const league = (await tx.query<{ id: string }>("select create_league('The big wins club', $1, $2) as id", [ZONE, ["Move for 20 minutes", "Read 10 pages", "Cook at home"]])).rows[0].id;
    const token = (await tx.query<{ token: string }>("select token from league_invites where league_id=$1", [league])).rows[0].token;
    for (const id of [demo.sam, ...people]) { await as(id); await tx.query("select join_league($1)", [token]); }
    const habits = (await tx.query<{ id: string }>("select id from league_habits where league_id=$1 order by position", [league])).rows.map((h) => h.id);
    const names = [...PHOTOS, ...CLIPS];
    let n = 0;
    for (const [p, user] of [demo.alex, demo.sam, ...people].entries()) for (let day = 1; day <= 5; day++) for (const [h, habit] of habits.entries()) {
      if ((p * 5 + day * 3 + h * 7) % 9 > 4) continue; // some days off for everyone
      const c = (await tx.query<{ id: string; user_id: string; created_at: Date }>(`insert into checkins(league_id,user_id,habit_id,checkin_date,created_at)
        select $1,$2,$3,d,(d + time '07:00' + $5::int * interval '7 minutes') at time zone '${ZONE}' from (select local_date(now(),'${ZONE}') - $4::int as d) x
        returning id, user_id, created_at`, [league, user, habit, day, (p * 13 + h * 41) % 120])).rows[0];
      await attach(tx, league, c, names[n++ % names.length]);
    }
    await tx.query("insert into auth.local_social(key,league) values ('big',$1)", [league]);
    return league;
  });
}

/** Messages to `to` in a league's chat from someone else in it, past the sending limit that real people have. */
export async function sendDemoMessages(db: PGlite, league: string, to: string, count: number) {
  await db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: to })]);
    const chat = (await tx.query<{ id: string }>("select league_chat($1) as id", [league])).rows[0].id;
    const from = (await tx.query<{ user_id: string }>("select user_id from league_members where league_id=$1 and user_id<>$2 order by joined_at limit 1", [league, to])).rows[0].user_id;
    await tx.query(`insert into messages(conversation_id,sender_id,body,created_at)
      select $1,$2,(array['Who is in today?','Just finished mine','Nice one!','On my way out now','That was a good one'])[1 + g % 5] || ' (' || g || ')', clock_timestamp() - make_interval(secs => ($3 - g) * 0.01)
      from generate_series(1,$3::int) g`, [chat, from, count]);
    await tx.query("update conversations set last_message_at=clock_timestamp() where id=$1", [chat]);
  });
}
