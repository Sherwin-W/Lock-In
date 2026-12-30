-- More everyday features.
--
--  * League basics: members can leave; the host can rename the league, add,
--    rename and retire habits, and remove a member (which also renews the
--    invite link so they can't walk back in with the old one).
--  * Check-ins: an optional caption; up to two rest days a week that keep a
--    streak alive.
--  * Social: emoji reactions on photos (with names, unlike thumbs), an
--    activity inbox with an unread count, a month calendar of your days, and
--    last week's recap.
--
-- Retired habits keep their check-ins and points; they just leave today's
-- list. Leaving or being removed deletes that member's check-ins and photos
-- in the league (same as before for a deleted league).

-- Tables and columns -------------------------------------------------------
alter table public.league_habits alter column position drop not null;
alter table public.league_habits add column retired_at timestamptz;
alter table public.league_habits add constraint league_habits_retired_position
  check ((retired_at is null) = (position is not null));

alter table public.checkins add column caption text
  check (caption is null or char_length(caption) between 1 and 80);

alter table public.league_cheers add column created_at timestamptz default now();
alter table public.league_plans add column created_at timestamptz default now();
alter table public.leagues add column host_since timestamptz;
alter table public.profiles add column activity_seen_at timestamptz;

create table public.rest_days (
  league_id uuid not null,
  user_id uuid not null,
  rest_date date not null,
  created_at timestamptz not null default now(),
  primary key (league_id, user_id, rest_date),
  foreign key (league_id, user_id) references public.league_members (league_id, user_id) on delete cascade
);

create table public.proof_emojis (
  checkin_id uuid not null references public.checkins (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  emoji text not null check (emoji in ('🔥', '💪', '👏', '😂', '😮', '❤️')),
  created_at timestamptz not null default now(),
  primary key (checkin_id, user_id, emoji)
);
create index proof_emojis_user_idx on public.proof_emojis (user_id);

alter table public.rest_days enable row level security;
alter table public.proof_emojis enable row level security;
revoke all on public.rest_days, public.proof_emojis from public, anon, authenticated;

-- No new check-ins or plans on a retired habit.
create function public.habit_is_active()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.league_habits h where h.id = new.habit_id and h.retired_at is not null) then
    raise exception 'invalid_habit';
  end if;
  return new;
end;
$$;
create trigger checkins_habit_active before insert on public.checkins
  for each row execute function public.habit_is_active();
create trigger plans_habit_active before insert on public.league_plans
  for each row execute function public.habit_is_active();
revoke all on function public.habit_is_active() from public, anon, authenticated;

-- League basics --------------------------------------------------------------
create function public.require_host(p_league_id uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_uid uuid := public.require_user();
begin
  if not exists (select 1 from public.leagues l where l.id = p_league_id and l.created_by = v_uid) then
    raise exception 'not_league_owner';
  end if;
  return v_uid;
end;
$$;

-- Removes a member and everything they did in the league. Returns their photo
-- paths, which p_cleaner may then delete from storage.
create function public.drop_member(p_league_id uuid, p_user_id uuid, p_cleaner uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_paths jsonb;
begin
  with paths as (
    select p.photo_path from public.checkin_proofs p
    join public.checkins c on c.id = p.checkin_id
    where c.league_id = p_league_id and c.user_id = p_user_id
  ), kept as (
    insert into public.deleted_proof_paths (path, deleted_by)
    select photo_path, p_cleaner from paths
    on conflict (path) do update set deleted_by = excluded.deleted_by
    returning path
  )
  select coalesce(jsonb_agg(path), '[]'::jsonb) into v_paths from kept;
  delete from public.league_plans where league_id = p_league_id and created_by = p_user_id;
  delete from public.plan_members pm using public.league_plans pl
  where pm.plan_id = pl.id and pl.league_id = p_league_id and pm.user_id = p_user_id;
  delete from public.habit_pillars hp using public.league_habits h
  where hp.habit_id = h.id and h.league_id = p_league_id and hp.user_id = p_user_id;
  delete from public.league_members where league_id = p_league_id and user_id = p_user_id;
  return v_paths;
end;
$$;

create function public.leave_league(p_league_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := public.require_user();
begin
  if not public.is_league_member(p_league_id) then
    raise exception 'not_a_member';
  end if;
  if exists (select 1 from public.leagues l where l.id = p_league_id and l.created_by = v_uid) then
    raise exception 'host_cannot_leave';
  end if;
  return jsonb_build_object('removed_paths', public.drop_member(p_league_id, v_uid, v_uid));
end;
$$;

create function public.remove_member(p_league_id uuid, p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_host(p_league_id);
  v_paths jsonb;
begin
  if p_user_id is null or p_user_id = v_uid
     or not exists (select 1 from public.league_members m where m.league_id = p_league_id and m.user_id = p_user_id) then
    raise exception 'invalid_member';
  end if;
  v_paths := public.drop_member(p_league_id, p_user_id, v_uid);
  -- A fresh invite link, so the old one can't be used to come straight back.
  update public.league_invites set revoked_at = now() where league_id = p_league_id and revoked_at is null;
  insert into public.league_invites (league_id, created_by) values (p_league_id, v_uid);
  return jsonb_build_object('removed_paths', v_paths);
end;
$$;

create function public.rename_league(p_league_id uuid, p_name text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare v_name text := btrim(coalesce(p_name, ''));
begin
  perform public.require_host(p_league_id);
  if char_length(v_name) not between 1 and 60 then
    raise exception 'invalid_name';
  end if;
  update public.leagues set name = v_name where id = p_league_id;
  return v_name;
end;
$$;

-- Label rules shared by add and rename: 1–40 characters, unique among the
-- league's active habits (case-insensitive).
create function public.check_habit_label(p_league_id uuid, p_label text, p_except uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_label text := btrim(coalesce(p_label, ''));
begin
  if char_length(v_label) not between 1 and 40 then
    raise exception 'invalid_habit_label';
  end if;
  if exists (select 1 from public.league_habits h
             where h.league_id = p_league_id and h.retired_at is null
               and h.id is distinct from p_except and lower(h.label) = lower(v_label)) then
    raise exception 'duplicate_habit';
  end if;
  return v_label;
end;
$$;

create function public.add_habit(p_league_id uuid, p_label text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_label text;
  v_position smallint;
  v_id uuid;
begin
  perform public.require_host(p_league_id);
  perform 1 from public.leagues where id = p_league_id for update;
  v_label := public.check_habit_label(p_league_id, p_label, null);
  select min(n)::smallint into v_position from generate_series(1, 5) n
  where not exists (select 1 from public.league_habits h where h.league_id = p_league_id and h.position = n);
  if v_position is null then
    raise exception 'invalid_habit_count';
  end if;
  insert into public.league_habits (league_id, label, position)
  values (p_league_id, v_label, v_position) returning id into v_id;
  return v_id;
end;
$$;

create function public.rename_habit(p_habit_id uuid, p_label text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_league uuid;
  v_label text;
begin
  select h.league_id into v_league from public.league_habits h where h.id = p_habit_id and h.retired_at is null;
  if not found then
    raise exception 'invalid_habit';
  end if;
  perform public.require_host(v_league);
  v_label := public.check_habit_label(v_league, p_label, p_habit_id);
  update public.league_habits set label = v_label where id = p_habit_id;
  return v_label;
end;
$$;

create function public.retire_habit(p_habit_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_league uuid;
begin
  select h.league_id into v_league from public.league_habits h where h.id = p_habit_id and h.retired_at is null;
  if not found then
    raise exception 'invalid_habit';
  end if;
  perform public.require_host(v_league);
  perform 1 from public.leagues where id = v_league for update;
  if (select count(*) from public.league_habits h where h.league_id = v_league and h.retired_at is null) <= 1 then
    raise exception 'last_habit';
  end if;
  update public.league_habits set retired_at = public.app_now(), position = null where id = p_habit_id;
  delete from public.league_plans p where p.habit_id = p_habit_id and p.starts_at > public.app_now();
end;
$$;

-- Transfer also records when hosting changed hands (for the inbox).
create or replace function public.transfer_league(p_league_id uuid, p_new_owner uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := public.require_host(p_league_id);
begin
  if p_new_owner is null or p_new_owner = v_uid
     or not exists (select 1 from public.league_members m
                    where m.league_id = p_league_id and m.user_id = p_new_owner) then
    raise exception 'invalid_member';
  end if;
  update public.leagues set created_by = p_new_owner, host_since = now() where id = p_league_id;
  update public.league_invites set created_by = p_new_owner
  where league_id = p_league_id and revoked_at is null;
end;
$$;

-- Captions -------------------------------------------------------------------
create function public.set_checkin_caption(p_checkin_id uuid, p_caption text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_caption text := nullif(btrim(coalesce(p_caption, '')), '');
begin
  if v_caption is not null and char_length(v_caption) > 80 then
    raise exception 'invalid_caption';
  end if;
  update public.checkins set caption = v_caption
  where id = p_checkin_id and user_id = v_uid;
  if not found then
    raise exception 'invalid_checkin';
  end if;
  return v_caption;
end;
$$;

-- Rest days ------------------------------------------------------------------
-- Today or a day later this week or next; at most two per Monday–Sunday week.
create function public.set_rest_day(p_league_id uuid, p_date date, p_rest boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_today date := public.local_date(public.app_now(), public.member_league_tz(p_league_id, v_uid));
begin
  if p_date is null or p_date < v_today or p_date > v_today + 13 then
    raise exception 'invalid_rest_day';
  end if;
  if coalesce(p_rest, false) then
    if (select count(*) from public.rest_days r
        where r.league_id = p_league_id and r.user_id = v_uid and r.rest_date <> p_date
          and public.week_start(r.rest_date) = public.week_start(p_date)) >= 2 then
      raise exception 'rest_days_used';
    end if;
    insert into public.rest_days (league_id, user_id, rest_date) values (p_league_id, v_uid, p_date)
    on conflict do nothing;
  else
    delete from public.rest_days where league_id = p_league_id and user_id = v_uid and rest_date = p_date;
  end if;
  return jsonb_build_object(
    'rest_today', exists (select 1 from public.rest_days r where r.league_id = p_league_id and r.user_id = v_uid and r.rest_date = v_today),
    'rest_left', 2 - (select count(*) from public.rest_days r where r.league_id = p_league_id and r.user_id = v_uid
                      and public.week_start(r.rest_date) = public.week_start(v_today)));
end;
$$;

-- Emoji reactions -------------------------------------------------------------
create function public.proof_emoji_summary(p_checkin_id uuid, p_uid uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'emoji', e.emoji, 'count', e.n, 'mine', e.mine, 'names', e.names)
         order by e.first), '[]'::jsonb)
  from (
    select x.emoji, count(*) as n, bool_or(x.user_id = p_uid) as mine, min(x.created_at) as first,
           jsonb_agg(p.display_name order by x.created_at) as names
    from public.proof_emojis x join public.profiles p on p.id = x.user_id
    where x.checkin_id = p_checkin_id
    group by x.emoji
  ) e
$$;

create function public.toggle_proof_emoji(p_checkin_id uuid, p_emoji text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_owner uuid;
begin
  select c.user_id into v_owner from public.checkins c
  where c.id = p_checkin_id
    and exists (select 1 from public.league_members m where m.league_id = c.league_id and m.user_id = v_uid);
  if not found then
    raise exception 'invalid_checkin';
  end if;
  if v_owner = v_uid then
    raise exception 'cannot_react_own';
  end if;
  if p_emoji is null or p_emoji not in ('🔥', '💪', '👏', '😂', '😮', '❤️') then
    raise exception 'invalid_emoji';
  end if;
  delete from public.proof_emojis where checkin_id = p_checkin_id and user_id = v_uid and emoji = p_emoji;
  if not found then
    insert into public.proof_emojis (checkin_id, user_id, emoji) values (p_checkin_id, v_uid, p_emoji);
  end if;
  return public.proof_emoji_summary(p_checkin_id, v_uid);
end;
$$;

-- Activity inbox ----------------------------------------------------------------
-- The last 14 days of things that happened to you or in your leagues, newest
-- first. Thumbs stay anonymous (totals only); everything else has a name.
create function public.my_activity()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_since timestamptz := now() - interval '14 days';
  v_seen timestamptz;
  v_items jsonb;
begin
  select p.activity_seen_at into v_seen from public.profiles p where p.id = v_uid;
  with mine as (
    select m.league_id, m.joined_at, l.name as league_name
    from public.league_members m join public.leagues l on l.id = m.league_id
    where m.user_id = v_uid
  ), items as (
    select 'joined' as kind, o.joined_at as at, mine.league_id, mine.league_name,
           o.user_id as actor_id, p.display_name as actor_name,
           null::text as habit_label, null::uuid as checkin_id, null::int as up, null::int as down, null::text as emoji
    from mine join public.league_members o on o.league_id = mine.league_id
    join public.profiles p on p.id = o.user_id
    where o.user_id <> v_uid and o.joined_at > mine.joined_at and o.joined_at > v_since
    union all
    select 'cheer', coalesce(c.created_at, c.sent_date::timestamptz), mine.league_id, mine.league_name,
           c.sender_id, p.display_name, null, null, null, null, null
    from mine join public.league_cheers c on c.league_id = mine.league_id and c.recipient_id = v_uid
    join public.profiles p on p.id = c.sender_id
    where coalesce(c.created_at, c.sent_date::timestamptz) > v_since
    union all
    select 'thumbs', max(r.created_at), mine.league_id, mine.league_name,
           null, null, h.label, c.id,
           (count(*) filter (where r.vote = 1))::int, (count(*) filter (where r.vote = -1))::int, null
    from mine join public.checkins c on c.league_id = mine.league_id and c.user_id = v_uid
    join public.league_habits h on h.id = c.habit_id
    join public.proof_reactions r on r.checkin_id = c.id
    where r.created_at > v_since
    group by mine.league_id, mine.league_name, h.label, c.id
    union all
    select 'emoji', e.created_at, mine.league_id, mine.league_name,
           e.user_id, p.display_name, h.label, c.id, null, null, e.emoji
    from mine join public.checkins c on c.league_id = mine.league_id and c.user_id = v_uid
    join public.league_habits h on h.id = c.habit_id
    join public.proof_emojis e on e.checkin_id = c.id
    join public.profiles p on p.id = e.user_id
    where e.created_at > v_since
    union all
    select 'plan', pl.created_at, mine.league_id, mine.league_name,
           pl.created_by, p.display_name, h.label, null, null, null, null
    from mine join public.league_plans pl on pl.league_id = mine.league_id
    join public.league_habits h on h.id = pl.habit_id
    join public.profiles p on p.id = pl.created_by
    where pl.created_by <> v_uid and pl.cancelled_at is null and pl.created_at > v_since
    union all
    select 'host', l.host_since, l.id, l.name, null, null, null, null, null, null, null
    from public.leagues l
    where l.created_by = v_uid and l.host_since > v_since
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'kind', i.kind, 'at', i.at, 'league_id', i.league_id, 'league_name', i.league_name,
           'actor_id', i.actor_id, 'actor_name', i.actor_name, 'habit_label', i.habit_label,
           'checkin_id', i.checkin_id, 'up', i.up, 'down', i.down, 'emoji', i.emoji,
           'unread', v_seen is null or i.at > v_seen) order by i.at desc), '[]'::jsonb)
  into v_items
  from (select * from items order by at desc limit 60) i;
  return jsonb_build_object(
    'seen_at', v_seen,
    'unread', (select count(*) from jsonb_array_elements(v_items) x where (x ->> 'unread')::boolean),
    'items', v_items);
end;
$$;

create function public.mark_activity_seen()
returns timestamptz
language sql
security definer
set search_path = ''
as $$
  update public.profiles set activity_seen_at = now() where id = public.require_user() returning activity_seen_at
$$;

-- Calendar ------------------------------------------------------------------------
-- Your days in one month of a league: check-ins (with photo paths) and rest days.
create function public.my_calendar(p_league_id uuid, p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_tz text := public.member_league_tz(p_league_id, v_uid);
  v_start date := date_trunc('month', coalesce(p_month, public.local_date(public.app_now(), v_tz)))::date;
  v_end date := (v_start + interval '1 month')::date - 1;
begin
  return jsonb_build_object(
    'month', v_start,
    'today', public.local_date(public.app_now(), v_tz),
    'first_day', (select min(c.checkin_date) from public.checkins c where c.league_id = p_league_id and c.user_id = v_uid),
    'checkins', coalesce((
      select jsonb_agg(jsonb_build_object(
        'checkin_id', c.id, 'date', c.checkin_date, 'habit_label', h.label, 'caption', c.caption,
        'counts', s.counts,
        'path', (select pr.photo_path from public.checkin_proofs pr where pr.checkin_id = c.id order by pr.round desc limit 1))
        order by c.checkin_date, c.created_at)
      from public.checkins c
      join public.league_habits h on h.id = c.habit_id
      cross join lateral public.checkin_state(c.id) s
      where c.league_id = p_league_id and c.user_id = v_uid and c.checkin_date between v_start and v_end), '[]'::jsonb),
    'rest_days', coalesce((
      select jsonb_agg(r.rest_date order by r.rest_date) from public.rest_days r
      where r.league_id = p_league_id and r.user_id = v_uid and r.rest_date between v_start and v_end), '[]'::jsonb));
end;
$$;

-- Weekly recap ----------------------------------------------------------------------
-- Last Monday–Sunday in the league: your points and rank, day by day, the top
-- player, and how many perfect days you had.
create function public.my_week_recap(p_league_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_tz text := public.member_league_tz(p_league_id, v_uid);
  v_start date := public.week_start(public.local_date(public.app_now(), v_tz)) - 7;
  v_habits int := (select count(*) from public.league_habits h where h.league_id = p_league_id and h.retired_at is null);
  v_me record;
  v_top record;
  v_days jsonb;
begin
  select s.points, s.rank into v_me from public.standings_on(p_league_id, v_start) s where s.user_id = v_uid;
  select s.display_name, s.points, s.user_id into v_top from public.standings_on(p_league_id, v_start) s limit 1;
  select jsonb_agg(jsonb_build_object('date', d::date, 'points', (
           select count(*) from public.checkins c cross join lateral public.checkin_state(c.id) s
           where c.league_id = p_league_id and c.user_id = v_uid and c.checkin_date = d::date and s.counts)) order by d)
  into v_days from generate_series(v_start, v_start + 6, interval '1 day') d;
  return jsonb_build_object(
    'week_start', v_start,
    'week_end', v_start + 6,
    'league_name', (select l.name from public.leagues l where l.id = p_league_id),
    'points', coalesce(v_me.points, 0),
    'rank', v_me.rank,
    'members', (select count(*) from public.league_members m where m.league_id = p_league_id),
    'days', v_days,
    'active_days', (select count(*) from jsonb_array_elements(v_days) x where (x ->> 'points')::int > 0),
    'perfect_days', (select count(*) from jsonb_array_elements(v_days) x where v_habits > 0 and (x ->> 'points')::int >= v_habits),
    'habit_count', v_habits,
    'top', case when v_top.user_id is null or v_top.points = 0 then null
                else jsonb_build_object('name', v_top.display_name, 'points', v_top.points, 'is_me', v_top.user_id = v_uid) end);
end;
$$;

-- Updated read functions -----------------------------------------------------------
-- Today's list shows active habits only, with captions.
create or replace function public.day_habits(p_league_id uuid, p_uid uuid, p_date date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'habit_id', h.id, 'label', h.label,
           'completed', c.id is not null,
           'checkin_id', c.id,
           'status', s.status,
           'caption', c.caption,
           'counts', coalesce(s.counts, false)) order by h.position), '[]'::jsonb)
  from public.league_habits h
  left join public.checkins c
    on c.habit_id = h.id and c.user_id = p_uid and c.checkin_date = p_date
  left join lateral public.checkin_state(c.id) s on true
  where h.league_id = p_league_id and h.retired_at is null
$$;

-- Perfect days count active habits only.
create or replace function public.league_week_on(p_league_id uuid, p_on date)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_tz text;
  v_start date := public.week_start(p_on);
  v_members jsonb;
  v_days jsonb;
  v_history jsonb;
begin
  select l.time_zone into v_tz from public.leagues l
  where l.id = p_league_id and public.is_league_member(l.id);
  if not found then raise exception 'not_a_member'; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'user_id', s.user_id, 'display_name', s.display_name,
    'trust', coalesce((select t.trust from public.league_trust(p_league_id) t where t.user_id=s.user_id),0), 'points', s.points, 'rank', s.rank, 'is_me', s.user_id = v_uid,
    'today_points', (select count(*) from public.checkins c where exists (select 1 from public.checkin_state(c.id) state where state.counts) and c.league_id = p_league_id
      and c.user_id = s.user_id and c.checkin_date = p_on),
    'active_days', (select count(distinct c.checkin_date) from public.checkins c
      where exists (select 1 from public.checkin_state(c.id) state where state.counts) and c.league_id = p_league_id and c.user_id = s.user_id
      and c.checkin_date between v_start and v_start + 6)
  )), '[]'::jsonb) into v_members
  from public.standings_on(p_league_id, p_on) s;

  select jsonb_agg(jsonb_build_object(
    'date', v_start + d,
    'points', (select count(*) from public.checkins c where exists (select 1 from public.checkin_state(c.id) state where state.counts) and c.league_id = p_league_id
      and c.user_id = v_uid and c.checkin_date = v_start + d),
    'participants', (select count(distinct c.user_id) from public.checkins c
      where exists (select 1 from public.checkin_state(c.id) state where state.counts) and c.league_id = p_league_id and c.checkin_date = v_start + d)
  ) order by d) into v_days from generate_series(0, 6) d;

  select jsonb_agg(jsonb_build_object(
    'week_start', v_start - n * 7, 'week_end', v_start - n * 7 + 6,
    'points', (select count(*) from public.checkins c where exists (select 1 from public.checkin_state(c.id) state where state.counts) and c.league_id = p_league_id
      and c.user_id = v_uid and c.checkin_date between v_start - n * 7 and v_start - n * 7 + 6),
    'active_days', (select count(distinct c.checkin_date) from public.checkins c
      where exists (select 1 from public.checkin_state(c.id) state where state.counts) and c.league_id = p_league_id and c.user_id = v_uid
      and c.checkin_date between v_start - n * 7 and v_start - n * 7 + 6),
    'shared_days', (select count(*) from (
      select c.checkin_date from public.checkins c where exists (select 1 from public.checkin_state(c.id) state where state.counts) and c.league_id = p_league_id
      and c.checkin_date between v_start - n * 7 and v_start - n * 7 + 6
      group by c.checkin_date having count(distinct c.user_id) >= 2
    ) shared)
  ) order by n) into v_history from generate_series(1, 4) n;

  return jsonb_build_object(
    'today', p_on, 'week_start', v_start, 'week_end', v_start + 6,
    'resets_at', (v_start + 7)::timestamp at time zone v_tz,
    'habit_count', (select count(*) from public.league_habits h where h.league_id = p_league_id and h.retired_at is null),
    'members', v_members, 'days', v_days, 'history', v_history,
    'best_points', coalesce((select max(w.points) from (
      select count(*) as points from public.checkins c
      where exists (select 1 from public.checkin_state(c.id) state where state.counts) and c.league_id = p_league_id and c.user_id = v_uid and c.checkin_date <= p_on
      group by public.week_start(c.checkin_date)
    ) w), 0)
  );
end;
$$;

-- Feed items carry the caption and emoji reactions.
create or replace function public.league_feed(p_league_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_tz text := public.member_league_tz(p_league_id, v_uid);
  v_now timestamptz := public.app_now();
  v_today date := public.local_date(v_now, v_tz);
  v_joined timestamptz;
begin
  select m.joined_at into v_joined from public.league_members m
  where m.league_id = p_league_id and m.user_id = v_uid;

  return coalesce((
    select jsonb_agg(item order by created desc)
    from (
      select c.created_at as created, jsonb_build_object(
        'checkin_id', c.id,
        'user_id', c.user_id,
        'display_name', p.display_name,
        'is_me', c.user_id = v_uid,
        'habit_label', h.label,
        'caption', c.caption,
        'emojis', public.proof_emoji_summary(c.id, v_uid),
        'checkin_date', c.checkin_date,
        'created_at', c.created_at,
        'status', s.status,
        'counts', s.counts,
        'can_challenge', c.user_id <> v_uid and s.r1 is null
                         and v_now <= c.created_at + interval '48 hours',
        'challenge_until', c.created_at + interval '48 hours',
        'can_appeal', c.user_id = v_uid and s.status = 'rejected' and s.r2 is null
                      and v_now < s.appeal_until,
        'appeal_until', s.appeal_until,
        'reactions', jsonb_build_object(
          'up', (select count(*) from public.proof_reactions r where r.checkin_id = c.id and r.vote = 1),
          'down', (select count(*) from public.proof_reactions r where r.checkin_id = c.id and r.vote = -1),
          'mine', (select r.vote from public.proof_reactions r where r.checkin_id = c.id and r.user_id = v_uid)),
        'proofs', (
          select coalesce(jsonb_agg(jsonb_build_object(
                   'path', pr.photo_path, 'round', pr.round,
                   'taken_at', pr.taken_at, 'note', pr.note)
                 order by pr.round, pr.created_at), '[]'::jsonb)
          from public.checkin_proofs pr where pr.checkin_id = c.id),
        'rounds', (
          select coalesce(jsonb_agg(jsonb_build_object(
                   'challenge_id', ch.id,
                   'round', ch.round,
                   'opened_by', op.display_name,
                   'closes_at', ch.closes_at,
                   'open', t.result = 'open',
                   'result', case when t.result = 'open' then null else t.result end,
                   'legit', case when t.result = 'open' then null else t.legit end,
                   'not_legit', case when t.result = 'open' then null else t.not_legit end,
                   'eligible', t.eligible,
                   'my_vote', (select v.legit from public.challenge_votes v
                               where v.challenge_id = ch.id and v.voter_id = v_uid),
                   'can_vote', t.result = 'open' and c.user_id <> v_uid
                               and v_joined <= ch.opened_at)
                 order by ch.round), '[]'::jsonb)
          from public.challenges ch
          join public.profiles op on op.id = ch.opened_by
          cross join lateral public.challenge_tally(ch.id) t
          where ch.checkin_id = c.id)
      ) as item
      from public.checkins c
      join public.profiles p on p.id = c.user_id
      join public.league_habits h on h.id = c.habit_id
      cross join lateral public.checkin_state(c.id) s
      where c.league_id = p_league_id and c.checkin_date >= v_today - 6
      order by c.created_at desc
      limit 100
    ) feed
  ), '[]'::jsonb);
end;
$$;

-- Streaks survive rest days; habits say if they are retired.
create or replace function public.stats_for(p_league_id uuid, p_uid uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := p_uid;
  v_tz text := public.member_league_tz(p_league_id, p_uid);
  v_today date := public.local_date(public.app_now(), v_tz);
  v_days date[];
  v_current int := 0;
  v_best int := 0;
  v_run int := 0;
  v_prev date;
  d date;
  v_rest_set date[];
begin
  -- Distinct days with at least one counting check-in, oldest first.
  select coalesce(array_agg(x.day order by x.day), '{}') into v_days from (
    select distinct c.checkin_date as day from public.checkins c
    where c.league_id = p_league_id and c.user_id = v_uid
      and exists (select 1 from public.checkin_state(c.id) s where s.counts)
  ) x;
  -- Rest days (up to today) bridge a streak without adding to it.
  select coalesce(array_agg(r.rest_date order by r.rest_date), '{}') into v_rest_set from public.rest_days r
  where r.league_id = p_league_id and r.user_id = v_uid and r.rest_date <= v_today
    and not (r.rest_date = any (v_days));
  for d in select x from unnest(v_days || v_rest_set) x order by x loop
    if d = any (v_rest_set) then
      v_run := case when v_prev is not null and d = v_prev + 1 then v_run else 0 end;
    else
      v_run := case when v_prev is not null and d = v_prev + 1 then v_run + 1 else 1 end;
    end if;
    v_best := greatest(v_best, v_run);
    v_prev := d;
  end loop;
  -- The current streak survives until today ends (yesterday still counts).
  if v_prev is not null and v_prev >= v_today - 1 then v_current := v_run; end if;

  return jsonb_build_object(
    'today', v_today,
    'habits', coalesce((
      select jsonb_agg(jsonb_build_object(
        'habit_id', h.id, 'label', h.label, 'retired', h.retired_at is not null,
        'pillar', (select hp.pillar from public.habit_pillars hp where hp.user_id = v_uid and hp.habit_id = h.id),
        'total', (select count(*) from public.checkins c where c.habit_id = h.id and c.user_id = v_uid
                  and exists (select 1 from public.checkin_state(c.id) s where s.counts)),
        'week', (select count(*) from public.checkins c where c.habit_id = h.id and c.user_id = v_uid
                 and c.checkin_date >= public.week_start(v_today)
                 and exists (select 1 from public.checkin_state(c.id) s where s.counts))
      ) order by h.retired_at nulls first, h.position)
      from public.league_habits h where h.league_id = p_league_id), '[]'::jsonb),
    'total_points', (select count(*) from public.checkins c where c.league_id = p_league_id and c.user_id = v_uid
                     and exists (select 1 from public.checkin_state(c.id) s where s.counts)),
    'active_days', coalesce(array_length(v_days, 1), 0),
    'current_streak', v_current,
    'best_streak', v_best,
    'rest_today', exists (select 1 from public.rest_days r where r.league_id = p_league_id and r.user_id = v_uid and r.rest_date = v_today),
    'rest_left', 2 - (select count(*) from public.rest_days r where r.league_id = p_league_id and r.user_id = v_uid
                      and public.week_start(r.rest_date) = public.week_start(v_today)),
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

-- Grants --------------------------------------------------------------------------
revoke all on function
  public.require_host(uuid), public.drop_member(uuid, uuid, uuid), public.check_habit_label(uuid, text, uuid),
  public.proof_emoji_summary(uuid, uuid),
  public.leave_league(uuid), public.remove_member(uuid, uuid), public.rename_league(uuid, text),
  public.add_habit(uuid, text), public.rename_habit(uuid, text), public.retire_habit(uuid),
  public.set_checkin_caption(uuid, text), public.set_rest_day(uuid, date, boolean),
  public.toggle_proof_emoji(uuid, text), public.my_activity(), public.mark_activity_seen(),
  public.my_calendar(uuid, date), public.my_week_recap(uuid)
  from public, anon, authenticated;
grant execute on function
  public.leave_league(uuid), public.remove_member(uuid, uuid), public.rename_league(uuid, text),
  public.add_habit(uuid, text), public.rename_habit(uuid, text), public.retire_habit(uuid),
  public.set_checkin_caption(uuid, text), public.set_rest_day(uuid, date, boolean),
  public.toggle_proof_emoji(uuid, text), public.my_activity(), public.mark_activity_seen(),
  public.my_calendar(uuid, date), public.my_week_recap(uuid)
  to authenticated;
