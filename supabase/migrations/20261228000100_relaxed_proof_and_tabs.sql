-- Tabbed app: relaxed photo proof (for now) + read models for Stats and Friends.
--
-- Photo rules are behind one switch, app_config.strict_proof (default off):
--   off -> any photo is accepted and counts for the day it is uploaded; the
--          same image may be reused. Peer review (challenges, votes, appeals)
--          still exists in the database; the UI simply hides it for now.
--   on  -> the original EXIF date / 02:00 grace / no-reuse rules apply.
-- Turn strict mode on later with:
--   insert into public.app_config values ('strict_proof', 'true')
--   on conflict (key) do update set value = excluded.value;

create table public.app_config (
  key text primary key,
  value jsonb not null
);
alter table public.app_config enable row level security;
revoke all on public.app_config from public, anon, authenticated;

create function public.strict_proof()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select (c.value #>> '{}')::boolean from public.app_config c where c.key = 'strict_proof'), false)
$$;

-- Relaxed: the upload time decides the day. Strict: unchanged behaviour.
create or replace function public.proof_taken_at(p_local timestamp, p_offset_min integer, p_time_zone text)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $$
declare v_at timestamptz;
begin
  if not public.strict_proof() then
    return public.app_now();
  end if;
  if p_local is null then
    raise exception 'photo_missing_date';
  end if;
  if p_offset_min is null then
    v_at := p_local at time zone p_time_zone;
  elsif p_offset_min between -840 and 840 then
    v_at := (p_local - make_interval(mins => p_offset_min)) at time zone 'UTC';
  else
    raise exception 'invalid_photo';
  end if;
  if v_at > public.app_now() + interval '10 minutes' then
    raise exception 'photo_in_future';
  end if;
  return v_at;
end;
$$;

-- Reuse is only refused in strict mode, so the table constraint becomes a check.
alter table public.checkin_proofs drop constraint checkin_proofs_user_id_photo_hash_key;
create index checkin_proofs_user_hash_idx on public.checkin_proofs (user_id, photo_hash);

create or replace function public.check_proof_upload(p_league_id uuid, p_uid uuid, p_path text, p_hash text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$'
     or not public.proof_path_ok(p_path)
     or split_part(p_path, '/', 1) <> p_league_id::text
     or split_part(p_path, '/', 2) <> p_uid::text
     or not exists (select 1 from storage.objects o
                    where o.bucket_id = 'proofs' and o.name = p_path)
     or exists (select 1 from public.checkin_proofs p where p.photo_path = p_path) then
    raise exception 'invalid_photo';
  end if;
  if public.strict_proof() and exists (select 1 from public.checkin_proofs p
             where p.user_id = p_uid and p.photo_hash = p_hash) then
    raise exception 'photo_reused';
  end if;
end;
$$;

-- Stats tab: my all-time numbers in one league --------------------------
create function public.my_stats(p_league_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_tz text := public.member_league_tz(p_league_id, v_uid);
  v_today date := public.local_date(public.app_now(), v_tz);
  v_days date[];
  v_current int := 0;
  v_best int := 0;
  v_run int := 0;
  v_prev date;
  d date;
begin
  -- Distinct days with at least one counting check-in, oldest first.
  select coalesce(array_agg(x.day order by x.day), '{}') into v_days from (
    select distinct c.checkin_date as day from public.checkins c
    where c.league_id = p_league_id and c.user_id = v_uid
      and exists (select 1 from public.checkin_state(c.id) s where s.counts)
  ) x;
  foreach d in array v_days loop
    v_run := case when v_prev is not null and d = v_prev + 1 then v_run + 1 else 1 end;
    v_best := greatest(v_best, v_run);
    v_prev := d;
  end loop;
  -- The current streak survives until today ends (yesterday still counts).
  if v_prev is not null and v_prev >= v_today - 1 then v_current := v_run; end if;

  return jsonb_build_object(
    'today', v_today,
    'habits', coalesce((
      select jsonb_agg(jsonb_build_object(
        'habit_id', h.id, 'label', h.label,
        'total', (select count(*) from public.checkins c where c.habit_id = h.id and c.user_id = v_uid
                  and exists (select 1 from public.checkin_state(c.id) s where s.counts)),
        'week', (select count(*) from public.checkins c where c.habit_id = h.id and c.user_id = v_uid
                 and c.checkin_date >= public.week_start(v_today)
                 and exists (select 1 from public.checkin_state(c.id) s where s.counts))
      ) order by h.position)
      from public.league_habits h where h.league_id = p_league_id), '[]'::jsonb),
    'total_points', (select count(*) from public.checkins c where c.league_id = p_league_id and c.user_id = v_uid
                     and exists (select 1 from public.checkin_state(c.id) s where s.counts)),
    'active_days', coalesce(array_length(v_days, 1), 0),
    'current_streak', v_current,
    'best_streak', v_best,
    'weeks_played', (select count(distinct public.week_start(x)) from unnest(v_days) x),
    'first_day', v_days[1],
    'cheers_sent', (select count(*) from public.league_cheers c where c.league_id = p_league_id and c.sender_id = v_uid),
    'cheers_received', (select count(*) from public.league_cheers c where c.league_id = p_league_id and c.recipient_id = v_uid),
    'shared_days', (select count(*) from unnest(v_days) x
                    where exists (select 1 from public.checkins c where c.league_id = p_league_id
                                  and c.user_id <> v_uid and c.checkin_date = x
                                  and exists (select 1 from public.checkin_state(c.id) s where s.counts)))
  );
end;
$$;

-- Friends tab: everyone who shares at least one league with me -----------
create function public.my_friends()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select m.league_id from public.league_members m where m.user_id = auth.uid()
  ), people as (
    select o.user_id,
           jsonb_agg(distinct l.name) as leagues,
           min(o.joined_at) as since
    from public.league_members o
    join mine on mine.league_id = o.league_id
    join public.leagues l on l.id = o.league_id
    where o.user_id <> auth.uid()
    group by o.user_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'user_id', p.user_id,
    'display_name', pr.display_name,
    'leagues', p.leagues,
    'since', p.since,
    'last_checkin', (select max(c.checkin_date) from public.checkins c
                     where c.user_id = p.user_id and c.league_id in (select league_id from mine)),
    'checkins_7d', (select count(*) from public.checkins c
                    where c.user_id = p.user_id and c.league_id in (select league_id from mine)
                      and c.checkin_date > (now() at time zone 'UTC')::date - 7)
  ) order by pr.display_name), '[]'::jsonb)
  from people p join public.profiles pr on pr.id = p.user_id
  where auth.uid() is not null
$$;

revoke all on function public.strict_proof() from public, anon, authenticated;
revoke all on function public.my_stats(uuid), public.my_friends() from public, anon;
grant execute on function public.my_stats(uuid), public.my_friends() to authenticated;
