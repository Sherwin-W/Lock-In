-- Habit League: date helpers and the mutation/read API.
-- Every public function takes identity from auth.uid() and the date from now().

create function public.local_date(p_at timestamptz, p_time_zone text)
returns date
language sql
stable
set search_path = ''
as $$ select (p_at at time zone p_time_zone)::date $$;

-- Monday of the ISO week containing p_date.
create function public.week_start(p_date date)
returns date
language sql
immutable
set search_path = ''
as $$ select p_date - (extract(isodow from p_date)::int - 1) $$;

create function public.require_user()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  return v_uid;
end;
$$;

-- create_league ----------------------------------------------------------
create function public.create_league(p_name text, p_time_zone text, p_habits text[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_name text := btrim(coalesce(p_name, ''));
  v_labels text[] := '{}';
  v_label text;
  v_league uuid;
  i int;
begin
  if char_length(v_name) not between 1 and 60 then
    raise exception 'invalid_name';
  end if;
  if p_time_zone is null
     or not (p_time_zone like '%/%' or p_time_zone = 'UTC')
     or not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = p_time_zone) then
    raise exception 'invalid_time_zone';
  end if;

  foreach v_label in array coalesce(p_habits, '{}') loop
    v_label := btrim(coalesce(v_label, ''));
    if v_label = '' then continue; end if;
    if char_length(v_label) > 40 then
      raise exception 'invalid_habit_label';
    end if;
    if lower(v_label) = any (select lower(x) from unnest(v_labels) x) then
      raise exception 'duplicate_habit';
    end if;
    v_labels := v_labels || v_label;
  end loop;
  if cardinality(v_labels) not between 1 and 5 then
    raise exception 'invalid_habit_count';
  end if;

  insert into public.leagues (name, time_zone, created_by)
  values (v_name, p_time_zone, v_uid) returning id into v_league;
  insert into public.league_members (league_id, user_id) values (v_league, v_uid);
  for i in 1 .. cardinality(v_labels) loop
    insert into public.league_habits (league_id, label, position)
    values (v_league, v_labels[i], i);
  end loop;
  insert into public.league_invites (league_id, created_by) values (v_league, v_uid);
  return v_league;
end;
$$;

-- invites ----------------------------------------------------------------
-- Preview of what a token points at. No rows for unknown/revoked tokens
-- (members still resolve, so a used link takes them back to the league).
create function public.preview_invite(p_token text)
returns table (league_id uuid, league_name text, already_member boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_uid uuid := public.require_user();
begin
  return query
    select l.id, l.name,
           exists (select 1 from public.league_members m
                   where m.league_id = l.id and m.user_id = v_uid)
    from public.league_invites i
    join public.leagues l on l.id = i.league_id
    where i.token = p_token
      and (i.revoked_at is null
           or exists (select 1 from public.league_members m
                      where m.league_id = l.id and m.user_id = v_uid));
end;
$$;

-- Idempotent: an existing member just gets the league id back.
create function public.join_league(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_league uuid;
  v_revoked timestamptz;
begin
  select i.league_id, i.revoked_at into v_league, v_revoked
  from public.league_invites i where i.token = p_token;
  if not found then
    raise exception 'invalid_invite';
  end if;
  if exists (select 1 from public.league_members m
             where m.league_id = v_league and m.user_id = v_uid) then
    return v_league;
  end if;
  if v_revoked is not null then
    raise exception 'invalid_invite';
  end if;
  insert into public.league_members (league_id, user_id) values (v_league, v_uid)
  on conflict do nothing;
  return v_league;
end;
$$;

-- League creator only: revokes every active invite and issues a fresh token.
create function public.rotate_invite(p_league_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_token text;
begin
  if not exists (select 1 from public.leagues l
                 where l.id = p_league_id and l.created_by = v_uid) then
    raise exception 'not_league_owner';
  end if;
  update public.league_invites set revoked_at = now()
  where league_id = p_league_id and revoked_at is null;
  insert into public.league_invites (league_id, created_by)
  values (p_league_id, v_uid) returning token into v_token;
  return v_token;
end;
$$;

-- check-ins --------------------------------------------------------------
create function public.league_today(p_league_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_tz text;
  v_today date;
  v_habits jsonb;
begin
  select l.time_zone into v_tz from public.leagues l
  where l.id = p_league_id
    and exists (select 1 from public.league_members m
                where m.league_id = l.id and m.user_id = v_uid);
  if not found then
    raise exception 'not_a_member';
  end if;
  v_today := public.local_date(now(), v_tz);

  select coalesce(jsonb_agg(jsonb_build_object(
           'habit_id', h.id, 'label', h.label,
           'completed', c.id is not null) order by h.position), '[]'::jsonb)
  into v_habits
  from public.league_habits h
  left join public.checkins c
    on c.habit_id = h.id and c.user_id = v_uid and c.checkin_date = v_today
  where h.league_id = p_league_id;

  return jsonb_build_object(
    'date', v_today,
    'habits', v_habits,
    'points', (select count(*) from jsonb_array_elements(v_habits) e
               where (e ->> 'completed')::boolean)
  );
end;
$$;

-- Explicit target state (not a toggle), so retries and double-submits are safe.
create function public.set_checkin(p_league_id uuid, p_habit_id uuid, p_completed boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_tz text;
  v_today date;
begin
  select l.time_zone into v_tz from public.leagues l
  where l.id = p_league_id
    and exists (select 1 from public.league_members m
                where m.league_id = l.id and m.user_id = v_uid);
  if not found then
    raise exception 'not_a_member';
  end if;
  if p_completed is null
     or not exists (select 1 from public.league_habits h
                    where h.id = p_habit_id and h.league_id = p_league_id) then
    raise exception 'invalid_habit';
  end if;
  v_today := public.local_date(now(), v_tz);

  if p_completed then
    insert into public.checkins (league_id, user_id, habit_id, checkin_date)
    values (p_league_id, v_uid, p_habit_id, v_today)
    on conflict (league_id, user_id, habit_id, checkin_date) do nothing;
  else
    delete from public.checkins
    where league_id = p_league_id and user_id = v_uid
      and habit_id = p_habit_id and checkin_date = v_today;
  end if;
  return public.league_today(p_league_id);
end;
$$;

-- standings --------------------------------------------------------------
-- Internal: week containing p_on. Not executable by API roles (tests call it
-- directly to pin the date).
create function public.standings_on(p_league_id uuid, p_on date)
returns table (user_id uuid, display_name text, points integer, rank integer)
language sql
stable
security definer
set search_path = ''
as $$
  with pts as (
    select m.user_id, m.joined_at, p.display_name,
           (select count(*)::int from public.checkins c
            where c.league_id = m.league_id and c.user_id = m.user_id
              and c.checkin_date between public.week_start(p_on)
                                     and public.week_start(p_on) + 6) as points
    from public.league_members m
    join public.profiles p on p.id = m.user_id
    where m.league_id = p_league_id
  )
  select pts.user_id, pts.display_name, pts.points,
         (rank() over (order by pts.points desc))::int
  from pts
  order by pts.points desc, pts.joined_at, pts.user_id;
$$;

create function public.league_standings(p_league_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_tz text;
  v_today date;
  v_start date;
begin
  select l.time_zone into v_tz from public.leagues l
  where l.id = p_league_id
    and exists (select 1 from public.league_members m
                where m.league_id = l.id and m.user_id = v_uid);
  if not found then
    raise exception 'not_a_member';
  end if;
  v_today := public.local_date(now(), v_tz);
  v_start := public.week_start(v_today);

  return jsonb_build_object(
    'week_start', v_start,
    'week_end', v_start + 6,
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
               'user_id', s.user_id, 'display_name', s.display_name,
               'points', s.points, 'rank', s.rank,
               'is_me', s.user_id = v_uid))
      from public.standings_on(p_league_id, v_today) s), '[]'::jsonb)
  );
end;
$$;

-- grants -----------------------------------------------------------------
revoke all on function
  public.local_date(timestamptz, text), public.week_start(date),
  public.require_user(), public.standings_on(uuid, date)
  from public, anon, authenticated;

revoke all on function
  public.create_league(text, text, text[]), public.preview_invite(text),
  public.join_league(text), public.rotate_invite(uuid),
  public.league_today(uuid), public.set_checkin(uuid, uuid, boolean),
  public.league_standings(uuid)
  from public, anon;
grant execute on function
  public.create_league(text, text, text[]), public.preview_invite(text),
  public.join_league(text), public.rotate_invite(uuid),
  public.league_today(uuid), public.set_checkin(uuid, uuid, boolean),
  public.league_standings(uuid)
  to authenticated;
