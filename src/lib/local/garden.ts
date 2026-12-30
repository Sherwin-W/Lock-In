import type { PGlite, Transaction } from "@electric-sql/pglite";
import { PILLARS, STAGE_AT, type PillarId } from "@/features/app/stats/pillars";
import type { DemoData } from "./demo";

/**
 * Local demo only. Lets the demo friends have varied pets without inventing
 * check-ins: a per-person bonus is added to the pillar totals that stats_for()
 * reports, so the hexagon and the garden (which both read it) always agree.
 * Real check-ins still count on top. Lives in the auth schema of the local
 * database; no migration, and nothing in production, knows about it.
 */
const MARK = "local demo pillar bonus";
export async function installPillarBonus(db: PGlite) {
  const { rows } = await db.query<{ src: string }>("select prosrc as src from pg_proc where oid = 'public.stats_for(uuid,uuid)'::regprocedure");
  if (rows[0].src.includes(MARK)) return;
  // First run, or a new migration replaced stats_for(): wrap the current one.
  await db.transaction(async (tx) => {
    await tx.exec(`
      create table if not exists auth.local_pillar_bonus (user_id uuid, pillar text, points int not null, primary key (user_id, pillar));
      drop function if exists auth.stats_for_real(uuid, uuid);
      alter function public.stats_for(uuid, uuid) set schema auth;
      alter function auth.stats_for(uuid, uuid) rename to stats_for_real;
      create function public.stats_for(p_league_id uuid, p_uid uuid) returns jsonb
      language plpgsql stable security definer set search_path = '' as $$
      declare s jsonb := auth.stats_for_real(p_league_id, p_uid); b record; i int; -- ${MARK}
      begin
        for b in select * from auth.local_pillar_bonus x where x.user_id = p_uid loop
          if b.pillar = 'heart' then
            s := jsonb_set(s, '{shared_days}', to_jsonb(greatest(0, (s ->> 'shared_days')::int + b.points)));
          elsif b.pillar = 'grit' then
            s := jsonb_set(s, '{active_days}', to_jsonb(greatest(0, (s ->> 'active_days')::int + b.points)));
          else
            select min(t.n) - 1 into i from jsonb_array_elements(s -> 'habits') with ordinality t(h, n)
              where coalesce(t.h ->> 'pillar', public.guess_pillar(t.h ->> 'label')) = b.pillar;
            if i is not null then
              s := jsonb_set(s, array['habits', i::text, 'total'], to_jsonb(greatest(0, (s #>> array['habits', i::text, 'total'])::int + b.points)));
            elsif b.points > 0 then
              s := jsonb_set(s, '{habits}', (s -> 'habits') || jsonb_build_object('habit_id', '00000000-0000-4000-8000-000000000001',
                'label', 'Lights out by 11', 'retired', true, 'pillar', b.pillar, 'total', b.points, 'week', 0));
            end if;
          end if;
        end loop;
        return s;
      end $$;
      revoke all on function public.stats_for(uuid, uuid) from public, anon, authenticated;`);
  });
}

type Db = PGlite | Transaction;
async function pointsNow(db: Db, league: string, user: string, pet: PillarId) {
  return (await db.query<{ n: number }>("select public.pet_points(public.stats_for($1,$2),$3) as n", [league, user, pet])).rows[0].n;
}
/** Make a pillar show exactly `points` right now. */
export async function setPoints(db: Db, league: string, user: string, pet: PillarId, points: number) {
  await db.query("delete from auth.local_pillar_bonus where user_id=$1 and pillar=$2", [user, pet]);
  const real = await pointsNow(db, league, user, pet);
  await db.query("insert into auth.local_pillar_bonus values ($1,$2,$3)", [user, pet, points - real]);
}
export const pointsOf = pointsNow;

type Look = { points: number; food?: number; water?: number; energy?: number; happiness?: number; sleeping?: boolean };
const LOOKS: Record<"alex" | "sam", Record<PillarId, Look>> = {
  alex: {
    body: { points: 31, food: 88, water: 76, energy: 82, happiness: 92 },
    mind: { points: 14, food: 17, water: 66, energy: 71, happiness: 58 }, // hungry
    rest: { points: 54, food: 70, water: 72, energy: 34, happiness: 81, sleeping: true },
    craft: { points: STAGE_AT[1] - 1 }, // an egg, one "Make something" away from hatching
    heart: { points: 6, food: 72, water: 14, energy: 78, happiness: 52 }, // thirsty
    grit: { points: 19, food: 64, water: 61, energy: 68, happiness: 74 },
  },
  sam: {
    body: { points: 4, food: 58, water: 55, energy: 22, happiness: 40 }, // worn out
    mind: { points: 33, food: 81, water: 78, energy: 80, happiness: 79 },
    rest: { points: 1 },
    craft: { points: 58, food: 96, water: 94, energy: 97, happiness: 100 }, // as happy as can be
    heart: { points: 27, food: 74, water: 80, energy: 85, happiness: 88 },
    grit: { points: 8, food: 31, water: 69, energy: 66, happiness: 63 },
  },
};

export async function resetGarden(db: PGlite, demo: DemoData, who: "alex" | "sam") {
  const user = demo[who];
  await db.transaction(async (tx) => {
    await tx.query("insert into public.gardens(user_id) values ($1) on conflict do nothing", [user]);
    await tx.query("delete from public.garden_pets where user_id=$1", [user]);
    for (const { id } of PILLARS) {
      const look = LOOKS[who][id];
      await setPoints(tx, demo.league, user, id, look.points);
      await tx.query(`insert into public.garden_pets(user_id,pet,seen_stage,food,water,energy,happiness,activity,sleep_started_at,updated_at,credited_points)
        values ($1,$2,public.pet_stage($3),$4,$5,$6,$7,$8,case when $8='sleeping' then now() end,now(),$3)`,
      [user, id, look.points, look.food ?? 80, look.water ?? 80, look.energy ?? 100, look.happiness ?? 70, look.sleeping ? "sleeping" : "awake"]);
    }
  });
}

/** Once per local database: give Alex and Sam their gardens. Never resets them later. */
export async function prepareGardens(db: PGlite, demo: DemoData) {
  await db.exec("create table if not exists auth.local_garden_demo (who text primary key)");
  for (const who of ["alex", "sam"] as const) {
    if ((await db.query("insert into auth.local_garden_demo values ($1) on conflict do nothing returning who", [who])).rows.length) await resetGarden(db, demo, who);
  }
}
