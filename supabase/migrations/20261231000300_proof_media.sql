-- Photo and video proof: small thumbnails, short videos, and wins a page at a time.
--
-- Additive. Existing check-ins keep working: they simply have no thumbnail.
--  * A video is an .mp4 of at most 15 seconds and 5 MB and always has a
--    thumbnail (its poster). Photos should have one too.
--  * Files live in the same private bucket and folders as before, so exactly the
--    same people can see a thumbnail, a poster, a photo and a video.
--  * All check-in rules (whose day it counts for, one per habit and day, strict
--    dates and no reuse when strict proof is on) are the same for videos.

-- Files ------------------------------------------------------------------------
create or replace function public.proof_path_ok(p_name text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_name ~ ('^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
                            '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
                            '[A-Za-z0-9_-]{1,64}\.(jpg|mp4)$'), false)
$$;

update storage.buckets
set file_size_limit = 5242880, allowed_mime_types = array['image/jpeg', 'video/mp4']
where id = 'proofs';

alter table public.checkin_proofs
  add column kind text generated always as (case when photo_path like '%.mp4' then 'video' else 'photo' end) stored,
  add column thumb_path text unique,
  add column duration_ms integer,
  add column width integer check (width between 1 and 10000),
  add column height integer check (height between 1 and 10000),
  add constraint checkin_proofs_video check (
    photo_path not like '%.mp4'
    or (thumb_path is not null and duration_ms is not null and duration_ms between 1 and 15500)),
  add constraint checkin_proofs_thumb check (thumb_path is null or thumb_path like '%.jpg');

-- For the wins gallery: newest first, for a league or one member.
create index checkins_league_newest_idx on public.checkins (league_id, created_at desc, id desc);
create index checkins_member_newest_idx on public.checkins (league_id, user_id, created_at desc, id desc);

create or replace function public.proof_can_delete(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.proof_path_ok(p_name) and (
    (split_part(p_name, '/', 2) = auth.uid()::text
     and not exists (select 1 from public.checkin_proofs p where p.photo_path = p_name or p.thumb_path = p_name))
    or exists (select 1 from public.deleted_proof_paths d
               where d.path = p_name and d.deleted_by = auth.uid()))
$$;

-- An uploaded file that may become proof: in your own folder of this league,
-- there, unused, and (where Storage recorded it) of the right type and size.
create function public.check_proof_file(p_league_id uuid, p_uid uuid, p_path text, p_type text, p_max_bytes integer)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_meta jsonb;
begin
  if not public.proof_path_ok(p_path)
     or split_part(p_path, '/', 1) <> p_league_id::text
     or split_part(p_path, '/', 2) <> p_uid::text
     or p_path not like (case p_type when 'video/mp4' then '%.mp4' else '%.jpg' end)
     or exists (select 1 from public.checkin_proofs p where p.photo_path = p_path or p.thumb_path = p_path) then
    raise exception 'invalid_photo';
  end if;
  -- to_jsonb: local test databases have no metadata column.
  select coalesce(to_jsonb(o) -> 'metadata', '{}'::jsonb) into v_meta
  from storage.objects o where o.bucket_id = 'proofs' and o.name = p_path;
  if not found
     or coalesce(v_meta ->> 'mimetype', p_type) <> p_type
     or coalesce((v_meta ->> 'size')::bigint, 0) > p_max_bytes then
    raise exception 'invalid_photo';
  end if;
end;
$$;

-- Check in with a photo or a short video. p_media:
--   { path, thumb, hash, duration_ms, width, height }
create function public.submit_media_checkin(
  p_league_id uuid, p_habit_id uuid, p_media jsonb, p_taken_local timestamp, p_taken_offset_min integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_path text := p_media ->> 'path';
  v_thumb text := p_media ->> 'thumb';
  v_hash text := p_media ->> 'hash';
  v_video boolean := coalesce(p_media ->> 'path', '') like '%.mp4';
  v_ms integer := (p_media ->> 'duration_ms')::integer;
begin
  if v_thumb is null or v_thumb = v_path or v_hash is null or v_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_photo';
  end if;
  if v_video and (v_ms is null or v_ms < 1) then
    raise exception 'invalid_video';
  end if;
  if v_video and v_ms > 15500 then
    raise exception 'video_too_long';
  end if;
  perform public.check_proof_file(p_league_id, v_uid, v_path, case when v_video then 'video/mp4' else 'image/jpeg' end,
                                  case when v_video then 5242880 else 3145728 end);
  perform public.check_proof_file(p_league_id, v_uid, v_thumb, 'image/jpeg', 262144);
  -- submit_checkin applies every existing rule. The media details travel beside
  -- it for this transaction and are filled in as the proof row is written.
  perform set_config('app.proof_media', p_media::text, true);
  perform public.submit_checkin(p_league_id, p_habit_id, v_path, v_hash, p_taken_local, p_taken_offset_min);
  perform set_config('app.proof_media', '', true);
end;
$$;

-- Only fills in what submit_media_checkin checked a moment ago, for that very file.
create function public.fill_proof_media()
returns trigger
language plpgsql
set search_path = ''
as $$
declare v_media jsonb := nullif(current_setting('app.proof_media', true), '')::jsonb;
begin
  if v_media is not null and v_media ->> 'path' = new.photo_path then
    new.thumb_path := v_media ->> 'thumb';
    new.duration_ms := case when new.photo_path like '%.mp4' then (v_media ->> 'duration_ms')::integer end;
    new.width := (v_media ->> 'width')::integer;
    new.height := (v_media ->> 'height')::integer;
  end if;
  return new;
end;
$$;
create trigger checkin_proofs_media before insert on public.checkin_proofs
  for each row execute function public.fill_proof_media();

create function public.submit_media_checkin_snapshot(
  p_league_id uuid, p_habit_id uuid, p_media jsonb, p_taken_local timestamp, p_taken_offset_min integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public.submit_media_checkin(p_league_id, p_habit_id, p_media, p_taken_local, p_taken_offset_min);
  return public.league_snapshot(p_league_id);
end;
$$;

-- Your uploads in this league that never became proof (the app was closed half
-- way, say). A day old, so nothing still being sent is ever listed.
create function public.abandoned_proofs(p_league_id uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(x.name), '{}') from (
    select o.name from storage.objects o
    where o.bucket_id = 'proofs' and o.name like p_league_id::text || '/' || auth.uid()::text || '/%'
      and o.created_at < now() - interval '1 day'
      and not exists (select 1 from public.checkin_proofs p where p.photo_path = o.name or p.thumb_path = o.name)
    order by o.created_at limit 20) x
$$;

-- Removing a check-in, a member or a league hands back thumbnails too ----------------
create or replace function public.undo_checkin(p_league_id uuid, p_habit_id uuid, p_date date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_tz text := public.member_league_tz(p_league_id, v_uid);
  v_id uuid;
  v_paths jsonb;
begin
  select c.id into v_id from public.checkins c
  where c.league_id = p_league_id and c.user_id = v_uid
    and c.habit_id = p_habit_id and c.checkin_date = p_date;
  if v_id is not null then
    if not public.day_is_open(p_date, v_tz, public.app_now()) then
      raise exception 'day_closed';
    end if;
    if exists (select 1 from public.challenges ch where ch.checkin_id = v_id) then
      raise exception 'checkin_challenged';
    end if;
    select jsonb_agg(f.path) into v_paths from public.checkin_proofs p
    cross join lateral (values (p.photo_path), (p.thumb_path)) f(path)
    where p.checkin_id = v_id and f.path is not null;
    delete from public.checkins c where c.id = v_id;
  end if;
  return public.league_today(p_league_id)
         || jsonb_build_object('removed_paths', coalesce(v_paths, '[]'::jsonb));
end;
$$;

create or replace function public.drop_member(p_league_id uuid, p_user_id uuid, p_cleaner uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_paths jsonb;
begin
  with paths as (
    select f.path from public.checkin_proofs p
    join public.checkins c on c.id = p.checkin_id
    cross join lateral (values (p.photo_path), (p.thumb_path)) f(path)
    where c.league_id = p_league_id and c.user_id = p_user_id and f.path is not null
  ), kept as (
    insert into public.deleted_proof_paths (path, deleted_by)
    select path, p_cleaner from paths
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

create or replace function public.delete_league(p_league_id uuid, p_confirm text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_name text;
  v_paths jsonb;
begin
  select l.name into v_name from public.leagues l where l.id = p_league_id and l.created_by = v_uid;
  if not found then
    raise exception 'not_league_owner';
  end if;
  if lower(btrim(coalesce(p_confirm, ''))) <> lower(btrim(v_name)) then
    raise exception 'confirm_mismatch';
  end if;
  with paths as (
    select f.path from public.checkin_proofs p
    join public.checkins c on c.id = p.checkin_id
    cross join lateral (values (p.photo_path), (p.thumb_path)) f(path)
    where c.league_id = p_league_id and f.path is not null
  ), kept as (
    insert into public.deleted_proof_paths (path, deleted_by)
    select path, v_uid from paths
    on conflict (path) do update set deleted_by = excluded.deleted_by
    returning path
  )
  select coalesce(jsonb_agg(path), '[]'::jsonb) into v_paths from kept;
  delete from public.leagues where id = p_league_id;
  return jsonb_build_object('removed_paths', v_paths);
end;
$$;

-- Reading ---------------------------------------------------------------------------
-- One win, as p_uid sees it. The feed and the gallery both use it.
create function public.feed_item(p_checkin_id uuid, p_uid uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
        'checkin_id', c.id,
        'user_id', c.user_id,
        'display_name', p.display_name,
        'is_me', c.user_id = p_uid,
        'habit_label', h.label,
        'caption', c.caption,
        'emojis', public.proof_emoji_summary(c.id, p_uid),
        'checkin_date', c.checkin_date,
        'created_at', c.created_at,
        'status', s.status,
        'counts', s.counts,
        'can_challenge', c.user_id <> p_uid and s.r1 is null
                         and public.app_now() <= c.created_at + interval '48 hours',
        'challenge_until', c.created_at + interval '48 hours',
        'can_appeal', c.user_id = p_uid and s.status = 'rejected' and s.r2 is null
                      and public.app_now() < s.appeal_until,
        'appeal_until', s.appeal_until,
        'reactions', jsonb_build_object(
          'up', (select count(*) from public.proof_reactions r where r.checkin_id = c.id and r.vote = 1),
          'down', (select count(*) from public.proof_reactions r where r.checkin_id = c.id and r.vote = -1),
          'mine', (select r.vote from public.proof_reactions r where r.checkin_id = c.id and r.user_id = p_uid)),
        'proofs', (
          select coalesce(jsonb_agg(jsonb_build_object(
                   'path', pr.photo_path, 'round', pr.round, 'kind', pr.kind, 'thumb', pr.thumb_path,
                   'duration_ms', pr.duration_ms, 'width', pr.width, 'height', pr.height,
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
                               where v.challenge_id = ch.id and v.voter_id = p_uid),
                   'can_vote', t.result = 'open' and c.user_id <> p_uid
                               and mine.joined_at <= ch.opened_at)
                 order by ch.round), '[]'::jsonb)
          from public.challenges ch
          join public.profiles op on op.id = ch.opened_by
          cross join lateral public.challenge_tally(ch.id) t
          where ch.checkin_id = c.id)
      )
  from public.checkins c
  join public.profiles p on p.id = c.user_id
  join public.league_habits h on h.id = c.habit_id
  join public.league_members mine on mine.league_id = c.league_id and mine.user_id = p_uid
  cross join lateral public.checkin_state(c.id) s
  where c.id = p_checkin_id
$$;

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
  v_today date := public.local_date(public.app_now(), v_tz);
begin
  return coalesce((
    select jsonb_agg(public.feed_item(x.id, v_uid) order by x.created_at desc, x.id desc)
    from (select c.id, c.created_at from public.checkins c
          where c.league_id = p_league_id and c.checkin_date >= v_today - 6
          order by c.created_at desc, c.id desc limit 100) x), '[]'::jsonb);
end;
$$;

-- The league's wins of the last 7 days, a page at a time, newest first, for
-- everyone or one member. Pass the last item's created_at and id for the next page.
create function public.league_wins(p_league_id uuid, p_user_id uuid default null,
  p_before timestamptz default null, p_before_id uuid default null, p_limit integer default 24)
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
  v_limit integer := least(greatest(coalesce(p_limit, 24), 1), 60);
  v_ids uuid[];
begin
  select array_agg(x.id order by x.created_at desc, x.id desc) into v_ids from (
    select c.id, c.created_at from public.checkins c
    where c.league_id = p_league_id and c.checkin_date >= v_today - 6
      and (p_user_id is null or c.user_id = p_user_id)
      and (p_before is null or (c.created_at, c.id) < (p_before, coalesce(p_before_id, '00000000-0000-0000-0000-000000000000'::uuid)))
    order by c.created_at desc, c.id desc limit v_limit + 1) x;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(public.feed_item(u.id, v_uid) order by u.n)
                       from unnest(v_ids[1:v_limit]) with ordinality u(id, n)), '[]'::jsonb),
    'has_more', coalesce(array_length(v_ids, 1), 0) > v_limit);
end;
$$;

create or replace function public.my_calendar(p_league_id uuid, p_month date)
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
        'path', pr.photo_path, 'thumb', pr.thumb_path, 'kind', pr.kind)
        order by c.checkin_date, c.created_at)
      from public.checkins c
      join public.league_habits h on h.id = c.habit_id
      cross join lateral public.checkin_state(c.id) s
      left join lateral (select x.photo_path, x.thumb_path, x.kind from public.checkin_proofs x
                         where x.checkin_id = c.id order by x.round desc limit 1) pr on true
      where c.league_id = p_league_id and c.user_id = v_uid and c.checkin_date between v_start and v_end), '[]'::jsonb),
    'rest_days', coalesce((
      select jsonb_agg(r.rest_date order by r.rest_date) from public.rest_days r
      where r.league_id = p_league_id and r.user_id = v_uid and r.rest_date between v_start and v_end), '[]'::jsonb));
end;
$$;

-- Grants ------------------------------------------------------------------------------
revoke all on function
  public.check_proof_file(uuid, uuid, text, text, integer), public.fill_proof_media(), public.feed_item(uuid, uuid),
  public.submit_media_checkin(uuid, uuid, jsonb, timestamp, integer),
  public.submit_media_checkin_snapshot(uuid, uuid, jsonb, timestamp, integer),
  public.abandoned_proofs(uuid), public.league_wins(uuid, uuid, timestamptz, uuid, integer)
  from public, anon, authenticated;
grant execute on function
  public.submit_media_checkin_snapshot(uuid, uuid, jsonb, timestamp, integer),
  public.abandoned_proofs(uuid), public.league_wins(uuid, uuid, timestamptz, uuid, integer)
  to authenticated;
