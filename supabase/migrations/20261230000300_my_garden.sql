-- My Garden, phase 1: looking after the six pillar pets.
--
--  * Growth is NOT stored here. A pet's form always comes from the hexagon
--    (stats_for); garden_pets.seen_stage only remembers which form its owner
--    last saw, so the garden can play a hatch or evolution once.
--  * Care (food, water, energy, happiness) is stored with the time it was true.
--    Nothing ticks in the background: garden_advance() works out what happened
--    since then, on the server's clock.
--  * People read their own rows; every change goes through the functions below.
--  * Nothing here touches LP, check-ins or pillar points.
--
-- Additive only.

create table public.gardens (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  intro_done_at timestamptz
);

create table public.garden_pets (
  user_id uuid not null references public.gardens (user_id) on delete cascade,
  -- One pet per pillar for now. Later kinds of pet only need this check widened.
  pet text not null check (pet in ('body', 'mind', 'rest', 'craft', 'heart', 'grit')),
  seen_stage smallint not null default 0 check (seen_stage between 0 and 4),
  food double precision not null check (food between 0 and 100),
  water double precision not null check (water between 0 and 100),
  energy double precision not null check (energy between 0 and 100),
  happiness double precision not null check (happiness between 0 and 100),
  activity text not null default 'awake' check (activity in ('awake', 'sleeping')),
  sleep_started_at timestamptz,
  -- The moment the four numbers above were true.
  updated_at timestamptz not null default now(),
  -- Pillar points already turned into happiness (never goes down, so undoing
  -- and redoing a check-in earns nothing).
  credited_points int not null default 0 check (credited_points >= 0),
  -- A retried request carries the same id and is not applied twice.
  last_action_id uuid,
  primary key (user_id, pet),
  check ((activity = 'sleeping') = (sleep_started_at is not null))
);

alter table public.gardens enable row level security;
alter table public.garden_pets enable row level security;
revoke all on public.gardens, public.garden_pets from public, anon, authenticated;
grant select on public.gardens, public.garden_pets to authenticated;
create policy gardens_own on public.gardens for select to authenticated using (user_id = (select auth.uid()));
create policy garden_pets_own on public.garden_pets for select to authenticated using (user_id = (select auth.uid()));

-- Balancing ------------------------------------------------------------------
-- Every tunable number lives here. To rebalance: create or replace this
-- function in a new migration. The app reads the same values from the server.
create function public.garden_balance()
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    -- a newly hatched pet
    'start_food', 80, 'start_water', 80, 'start_energy', 100, 'start_happiness', 70,
    -- change per hour while awake
    'food_per_hour', 1.5, 'water_per_hour', 2, 'energy_per_hour', 3,
    -- energy gained per hour asleep (a full night's sleep takes under two hours)
    'sleep_per_hour', 60,
    -- one visit to the kitchen or the pond
    'meal', 60, 'drink', 60,
    -- a pet with at least this much politely says no
    'full_at', 90,
    -- happiness for a whole meal/drink of 60, or for 100 energy slept. A smaller
    -- top-up earns a smaller share, so extra visits never add up to more.
    'joy_meal', 6, 'joy_drink', 6, 'joy_sleep', 6,
    -- happiness per pillar point earned in real life, and the most per visit
    'joy_task', 4, 'joy_task_max', 12,
    -- all needs at or above healthy_at: happiness rises; any below low_at: it eases down
    'healthy_at', 40, 'low_at', 20, 'happier_per_hour', 2, 'sadder_per_hour', 0.5,
    -- time alone never takes a pet below these
    'need_floor', 15, 'happiness_floor', 35,
    -- so tired that it lies down by itself
    'auto_rest_at', 10,
    -- time away beyond cap_hours changes nothing; after dormant_hours the pet is
    -- found curled up, fully rested, with needs of at least dormant_need
    'cap_hours', 48, 'dormant_hours', 72, 'dormant_need', 40
  )
$$;

-- Growth, from the hexagon ----------------------------------------------------
-- These three mirror src/features/app/stats/pillars.ts (guessPillar, STAGE_AT,
-- pillarStates). tests/db/garden.test.ts fails if the two ever disagree.
create function public.guess_pillar(p_label text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_label ~* '\m(move|moving|gym|run|jog|walk|step|steps|workout|work out|exercise|stretch|yoga|sport|lift|swim|bike|cycle|hike|push.?ups?|train|cardio|dance|10k|pilates|climb)' then 'body'
    when p_label ~* '\m(sleep|wake|bed|early|meditat|breath|rest|nap|screen|phone|water|hydrat|calm|relax)' then 'rest'
    when p_label ~* '\m(read|study|learn|book|journal|language|duolingo|class|homework|lecture|podcast|news|pages?)' then 'mind'
    else 'craft'
  end
$$;

create function public.pet_stage(p_points int)
returns int
language sql
immutable
set search_path = ''
as $$ select case when p_points >= 50 then 4 when p_points >= 25 then 3 when p_points >= 10 then 2 when p_points >= 3 then 1 else 0 end $$;

create function public.pet_points(p_stats jsonb, p_pet text)
returns int
language sql
immutable
set search_path = ''
as $$
  select case p_pet
    when 'heart' then (p_stats ->> 'cheers_sent')::int + (p_stats ->> 'cheers_received')::int + (p_stats ->> 'shared_days')::int
    when 'grit' then (p_stats ->> 'active_days')::int
    else (select coalesce(sum((h ->> 'total')::int), 0)::int from jsonb_array_elements(p_stats -> 'habits') h
          where coalesce(h ->> 'pillar', public.guess_pillar(h ->> 'label')) = p_pet)
  end
$$;

-- Time passing ------------------------------------------------------------------
create function public.garden_advance(p public.garden_pets, p_now timestamptz)
returns public.garden_pets
language plpgsql
immutable
set search_path = ''
as $$
declare
  b constant jsonb := public.garden_balance();
  v_hours double precision := greatest(0, extract(epoch from p_now - p.updated_at) / 3600);
  v_left double precision := least(v_hours, (b ->> 'cap_hours')::double precision);
  v_at timestamptz := p.updated_at;
  v_floor constant double precision := (b ->> 'need_floor')::double precision;
  v_joy_floor constant double precision := (b ->> 'happiness_floor')::double precision;
  v_step double precision;
begin
  -- Eggs need nothing.
  if p.seen_stage = 0 then
    p.updated_at := greatest(p.updated_at, p_now);
    return p;
  end if;
  -- Quarter-hour steps, because sleeping and waking change what happens next.
  while v_left > 0 loop
    v_step := least(v_left, 0.25);
    if p.activity = 'sleeping' then
      v_step := least(v_step, greatest(0.0001, (100 - p.energy) / (b ->> 'sleep_per_hour')::double precision));
      p.energy := least(100, p.energy + v_step * (b ->> 'sleep_per_hour')::double precision);
      p.happiness := least(100, p.happiness + v_step * (b ->> 'sleep_per_hour')::double precision / 100 * (b ->> 'joy_sleep')::double precision);
      if p.energy > 99.99 then
        p.energy := 100; p.activity := 'awake'; p.sleep_started_at := null;
      end if;
    else
      -- least(x, ...) keeps a value that is already under the floor where it is.
      p.food := least(p.food, greatest(v_floor, p.food - v_step * (b ->> 'food_per_hour')::double precision));
      p.water := least(p.water, greatest(v_floor, p.water - v_step * (b ->> 'water_per_hour')::double precision));
      p.energy := greatest(0, p.energy - v_step * (b ->> 'energy_per_hour')::double precision);
      if least(p.food, p.water, p.energy) >= (b ->> 'healthy_at')::double precision then
        p.happiness := least(100, p.happiness + v_step * (b ->> 'happier_per_hour')::double precision);
      elsif least(p.food, p.water, p.energy) < (b ->> 'low_at')::double precision then
        p.happiness := least(p.happiness, greatest(v_joy_floor, p.happiness - v_step * (b ->> 'sadder_per_hour')::double precision));
      end if;
      if p.energy <= (b ->> 'auto_rest_at')::double precision then
        p.activity := 'sleeping'; p.sleep_started_at := v_at + make_interval(secs => v_step * 3600);
      end if;
    end if;
    v_at := v_at + make_interval(secs => v_step * 3600);
    v_left := v_left - v_step;
  end loop;
  -- A long break: they curled up and waited, so they are rested and not starving.
  if v_hours >= (b ->> 'dormant_hours')::double precision then
    p.activity := 'awake'; p.sleep_started_at := null; p.energy := 100;
    p.food := greatest(p.food, (b ->> 'dormant_need')::double precision);
    p.water := greatest(p.water, (b ->> 'dormant_need')::double precision);
  end if;
  p.updated_at := greatest(p.updated_at, p_now);
  return p;
end;
$$;

-- What the app is told about one pet. p_since: when it was last looked after.
create function public.garden_pet_json(p public.garden_pets, p_since timestamptz, p_evolved_from int default null)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'pet', p.pet,
    'food', round(p.food::numeric, 2), 'water', round(p.water::numeric, 2),
    'energy', round(p.energy::numeric, 2), 'happiness', round(p.happiness::numeric, 2),
    'activity', p.activity,
    'dormant', p.seen_stage > 0 and extract(epoch from p.updated_at - p_since) / 3600 >= (public.garden_balance() ->> 'dormant_hours')::double precision,
    'wakes_at', case when p.activity = 'sleeping' then
      p.updated_at + make_interval(secs => (100 - p.energy) / (public.garden_balance() ->> 'sleep_per_hour')::double precision * 3600) end,
    'evolved_from', p_evolved_from
  )
$$;

create function public.garden_new_pet(p_uid uuid, p_pet text, p_stage int, p_points int, p_now timestamptz)
returns public.garden_pets
language sql
immutable
set search_path = ''
as $$
  select row(p_uid, p_pet, p_stage::smallint, (b ->> 'start_food')::double precision, (b ->> 'start_water')::double precision,
             (b ->> 'start_energy')::double precision, (b ->> 'start_happiness')::double precision,
             'awake', null, p_now, p_points, null)::public.garden_pets
  from public.garden_balance() b
$$;

-- Looking without visiting (the preview on Tasks). Writes nothing.
create function public.garden_state(p_league_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_now timestamptz := public.app_now();
begin
  perform public.member_league_tz(p_league_id, v_uid);
  return jsonb_build_object(
    'now', v_now, 'balance', public.garden_balance(),
    'intro_done', exists (select 1 from public.gardens g where g.user_id = v_uid and g.intro_done_at is not null),
    'pets', (select jsonb_agg(public.garden_pet_json(public.garden_advance(x.r, v_now), (x.r).updated_at) order by x.n)
             from (select k.n, case when g.user_id is null then public.garden_new_pet(v_uid, k.pet, 1, 0, v_now) else g end as r
                   from unnest(array['body', 'mind', 'rest', 'craft', 'heart', 'grit']) with ordinality k(pet, n)
                   left join public.garden_pets g on g.user_id = v_uid and g.pet = k.pet) x));
end;
$$;

-- Opening the garden: catch up on time, notice growth, credit real-life tasks.
create function public.visit_garden(p_league_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_now timestamptz := public.app_now();
  b constant jsonb := public.garden_balance();
  v_stats jsonb := public.stats_for(p_league_id, v_uid);
  v_pets jsonb := '[]'::jsonb;
  v_pet text;
  v_points int;
  v_stage int;
  v_from int;
  v_since timestamptz;
  r public.garden_pets;
begin
  insert into public.gardens (user_id) values (v_uid) on conflict do nothing;
  foreach v_pet in array array['body', 'mind', 'rest', 'craft', 'heart', 'grit'] loop
    v_points := public.pet_points(v_stats, v_pet);
    v_stage := public.pet_stage(v_points);
    v_from := null;
    insert into public.garden_pets select (public.garden_new_pet(v_uid, v_pet, v_stage, v_points, v_now)).* on conflict do nothing;
    select * into r from public.garden_pets g where g.user_id = v_uid and g.pet = v_pet for update;
    v_since := r.updated_at;
    r := public.garden_advance(r, v_now);
    if v_stage > r.seen_stage then
      v_from := r.seen_stage;
      if r.seen_stage = 0 then
        r := public.garden_new_pet(v_uid, v_pet, v_stage, v_points, v_now);
      end if;
      r.seen_stage := v_stage;
    end if;
    if v_points > r.credited_points then
      if v_stage > 0 then
        r.happiness := least(100, r.happiness + least((b ->> 'joy_task_max')::int, (v_points - r.credited_points) * (b ->> 'joy_task')::int));
      end if;
      r.credited_points := v_points;
    end if;
    update public.garden_pets g set seen_stage = r.seen_stage, food = r.food, water = r.water, energy = r.energy,
      happiness = r.happiness, activity = r.activity, sleep_started_at = r.sleep_started_at,
      updated_at = r.updated_at, credited_points = r.credited_points
    where g.user_id = v_uid and g.pet = v_pet;
    v_pets := v_pets || public.garden_pet_json(r, v_since, v_from);
  end loop;
  return jsonb_build_object('now', v_now, 'balance', b, 'stats', v_stats, 'pets', v_pets,
    'intro_done', exists (select 1 from public.gardens g where g.user_id = v_uid and g.intro_done_at is not null));
end;
$$;

-- Feed, give water, tuck in or wake one pet. Returns what really happened.
create function public.care_for_pet(p_league_id uuid, p_pet text, p_action text, p_action_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_now timestamptz := public.app_now();
  b constant jsonb := public.garden_balance();
  v_full constant double precision := (b ->> 'full_at')::double precision;
  v_refused text;
  v_gain double precision;
  r public.garden_pets;
begin
  if p_action is null or p_action not in ('feed', 'drink', 'sleep', 'wake') or p_action_id is null then
    raise exception 'invalid_garden_action';
  end if;
  if p_pet is null or public.pet_stage(public.pet_points(public.stats_for(p_league_id, v_uid), p_pet)) = 0 then
    raise exception 'pet_not_hatched';
  end if;
  select * into r from public.garden_pets g where g.user_id = v_uid and g.pet = p_pet for update;
  if not found or r.seen_stage = 0 then
    raise exception 'pet_not_hatched';
  end if;
  if r.last_action_id = p_action_id then
    return jsonb_build_object('result', 'done', 'now', v_now, 'pet', public.garden_pet_json(public.garden_advance(r, v_now), v_now));
  end if;
  r := public.garden_advance(r, v_now);

  if p_action = 'feed' then
    if r.food >= v_full then v_refused := 'full';
    else
      v_gain := least(100 - r.food, (b ->> 'meal')::double precision);
      r.food := r.food + v_gain;
      r.happiness := least(100, r.happiness + v_gain / (b ->> 'meal')::double precision * (b ->> 'joy_meal')::double precision);
    end if;
  elsif p_action = 'drink' then
    if r.water >= v_full then v_refused := 'full';
    else
      v_gain := least(100 - r.water, (b ->> 'drink')::double precision);
      r.water := r.water + v_gain;
      r.happiness := least(100, r.happiness + v_gain / (b ->> 'drink')::double precision * (b ->> 'joy_drink')::double precision);
    end if;
  elsif p_action = 'sleep' then
    if r.activity = 'sleeping' then null;
    elsif r.energy >= v_full then v_refused := 'rested';
    else r.activity := 'sleeping'; r.sleep_started_at := v_now;
    end if;
  end if;
  -- Waking up, or being carried off to eat or drink.
  if p_action <> 'sleep' and v_refused is null and r.activity = 'sleeping' then
    r.activity := 'awake'; r.sleep_started_at := null;
  end if;

  update public.garden_pets g set food = r.food, water = r.water, energy = r.energy, happiness = r.happiness,
    activity = r.activity, sleep_started_at = r.sleep_started_at, updated_at = r.updated_at, last_action_id = p_action_id
  where g.user_id = v_uid and g.pet = p_pet;
  return jsonb_build_object('result', case when v_refused is null then 'done' else 'refused' end, 'reason', v_refused,
    'now', v_now, 'pet', public.garden_pet_json(r, v_now));
end;
$$;

create function public.finish_garden_intro()
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.gardens (user_id, intro_done_at) values (public.require_user(), now())
  on conflict (user_id) do update set intro_done_at = coalesce(public.gardens.intro_done_at, excluded.intro_done_at)
$$;

-- Grants -----------------------------------------------------------------------
revoke all on function
  public.garden_balance(), public.guess_pillar(text), public.pet_stage(int), public.pet_points(jsonb, text),
  public.garden_advance(public.garden_pets, timestamptz),
  public.garden_pet_json(public.garden_pets, timestamptz, int),
  public.garden_new_pet(uuid, text, int, int, timestamptz),
  public.garden_state(uuid), public.visit_garden(uuid),
  public.care_for_pet(uuid, text, text, uuid), public.finish_garden_intro()
  from public, anon, authenticated;
grant execute on function
  public.garden_state(uuid), public.visit_garden(uuid),
  public.care_for_pet(uuid, text, text, uuid), public.finish_garden_intro()
  to authenticated;
