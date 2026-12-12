import type { PGlite } from "@electric-sql/pglite";

export type DemoData = { alex: string; sam: string; league: string };

/** Local fixtures only. Existing demo and regular user data are never reset. */
export async function prepareDemo(db: PGlite): Promise<DemoData> {
  return db.transaction(async (tx) => {
    await tx.exec("create table if not exists auth.local_demo (id boolean primary key default true check(id), data jsonb not null)");
    const saved = await tx.query<{ data: DemoData }>("select data from auth.local_demo where id = true");
    if (saved.rows.length) return saved.rows[0].data;
    const people = await tx.query<{ id: string }>(`insert into auth.users(email, raw_user_meta_data) values
      ('alex@habit-league.demo', '{"display_name":"Alex"}'),
      ('sam@habit-league.demo', '{"display_name":"Sam"}') returning id`);
    const alex = people.rows[0].id;
    const sam = people.rows[1].id;
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: alex })]);
    const league = (await tx.query<{ id: string }>("select public.create_league('The little wins club', 'America/Los_Angeles', $1) as id", [["Move for 20 minutes", "Read 10 pages", "Make something"]])).rows[0].id;
    const invite = (await tx.query<{ token: string }>("select token from league_invites where league_id=$1", [league])).rows[0].token;
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: sam })]);
    await tx.query("select public.join_league($1)", [invite]);
    const habits = (await tx.query<{ id: string }>("select id from league_habits where league_id=$1 order by position", [league])).rows.map((h) => h.id);
    // Prior weeks demonstrate preserved recaps; no future or fabricated current-day wins for Alex.
    for (let week = 1; week <= 3; week++) {
      for (let day = 0; day < 6 - week; day++) {
        for (const habit of habits) {
          await tx.query(`insert into checkins(league_id,user_id,habit_id,checkin_date)
            values ($1,$2,$3, public.week_start(public.local_date(now(),'America/Los_Angeles')) - $4::int * 7 + $5::int)`, [league, alex, habit, week, day]);
          if (day < 3) await tx.query(`insert into checkins(league_id,user_id,habit_id,checkin_date)
            values ($1,$2,$3,public.week_start(public.local_date(now(),'America/Los_Angeles')) - $4::int * 7 + $5::int)`, [league, sam, habit, week, day]);
        }
      }
    }
    // At most two earlier wins this week: first promotion is within easy reach.
    await tx.query(`insert into checkins(league_id,user_id,habit_id,checkin_date)
      select $1,$2,h.id,public.local_date(now(),'America/Los_Angeles') - 1 from league_habits h
      where h.league_id=$1 and h.position <= 2 and extract(isodow from public.local_date(now(),'America/Los_Angeles')) > 1`, [league, alex]);
    await tx.query("insert into checkins(league_id,user_id,habit_id,checkin_date) values ($1,$2,$3,public.local_date(now(),'America/Los_Angeles'))", [league, sam, habits[0]]);
    const data = { alex, sam, league };
    await tx.query("insert into auth.local_demo(data) values ($1)", [JSON.stringify(data)]);
    return data;
  });
}
