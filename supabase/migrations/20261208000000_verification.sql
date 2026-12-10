-- Habit League: photo proof, peer challenges, appeals and trust points.
--
-- Rules (all times in the league's time zone, all computed here):
--   * Every check-in needs a photo. It counts for the day the photo was TAKEN.
--   * A day stays open for logging until 02:00 the next morning.
--   * Any other member can challenge a check-in within 48h of it being logged.
--     The challenge counts as the challenger's "not legit" vote.
--   * Members who joined before the challenge (except the owner) vote blind
--     (legit / not legit). A round closes when everyone eligible has voted or
--     after 48h.
--   * Result = majority of votes cast, with a quorum of min(2, eligible).
--     More "not legit" -> rejected; more "legit" -> upheld; tie or no quorum
--     -> the check-in stands. Points stand unless a majority actually says no.
--   * A rejected owner has 24h after the round closes to appeal once with
--     extra photo proof (same day) and an optional note. That opens a second,
--     final round with fresh votes.
--   * Trust: +1 for each voter whose latest vote matches the final outcome,
--     only when the deciding round had a real majority and >= 3 eligible voters.
--     Computed from votes, never stored.

-- Clock seam: tests replace this to pin time. Production is plain now().
create function public.app_now()
returns timestamptz
language sql
stable
set search_path = ''
as $$ select now() $$;

-- Tables -----------------------------------------------------------------
create table public.checkin_proofs (
  id uuid primary key default gen_random_uuid(),
  checkin_id uuid not null references public.checkins (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  round smallint not null check (round in (1, 2)),
  photo_path text not null unique,
  photo_hash text not null check (photo_hash ~ '^[0-9a-f]{64}$'),
  taken_at timestamptz not null,
  note text check (note is null or char_length(note) <= 280),
  created_at timestamptz not null default now(),
  -- the same photo file can never be used twice by one person
  unique (user_id, photo_hash)
);
create index checkin_proofs_checkin_idx on public.checkin_proofs (checkin_id);

create table public.challenges (
  id uuid primary key default gen_random_uuid(),
  checkin_id uuid not null references public.checkins (id) on delete cascade,
  round smallint not null check (round in (1, 2)),
  opened_by uuid not null references public.profiles (id) on delete cascade,
  opened_at timestamptz not null,
  closes_at timestamptz not null,
  unique (checkin_id, round)
);

create table public.challenge_votes (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  voter_id uuid not null references public.profiles (id) on delete cascade,
  legit boolean not null,
  voted_at timestamptz not null,
  primary key (challenge_id, voter_id)
);

-- No direct client access: everything goes through the functions below,
-- which is also what keeps votes blind while a round is open.
alter table public.checkin_proofs enable row level security;
alter table public.challenges enable row level security;
alter table public.challenge_votes enable row level security;
revoke all on public.checkin_proofs, public.challenges, public.challenge_votes
  from public, anon, authenticated;

-- Internal helpers -------------------------------------------------------
-- League time zone for a member, or not_a_member.
create function public.member_league_tz(p_league_id uuid, p_uid uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_tz text;
begin
  select l.time_zone into v_tz from public.leagues l
  where l.id = p_league_id
    and exists (select 1 from public.league_members m
                where m.league_id = l.id and m.user_id = p_uid);
  if not found then
    raise exception 'not_a_member';
  end if;
  return v_tz;
end;
$$;

-- A day accepts check-ins while it is today, or yesterday before 02:00.
create function public.day_is_open(p_date date, p_time_zone text, p_now timestamptz)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_date = public.local_date(p_now, p_time_zone)
      or (p_date = public.local_date(p_now, p_time_zone) - 1
          and (p_now at time zone p_time_zone)::time < time '02:00')
$$;

-- Photo capture time from EXIF: local wall-clock time plus an optional UTC
-- offset in minutes. Without an offset the league's zone is assumed.
create function public.proof_taken_at(p_local timestamp, p_offset_min integer, p_time_zone text)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $$
declare v_at timestamptz;
begin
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

-- Storage paths look like <league_id>/<user_id>/<name>.jpg
create function public.proof_path_ok(p_name text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_name ~ ('^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
                            '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
                            '[A-Za-z0-9_-]{1,64}\.jpg$'), false)
$$;

-- The upload must exist, sit in the caller's folder of this league, be unused,
-- and not be a photo this user has used before.
create function public.check_proof_upload(p_league_id uuid, p_uid uuid, p_path text, p_hash text)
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
  if exists (select 1 from public.checkin_proofs p
             where p.user_id = p_uid and p.photo_hash = p_hash) then
    raise exception 'photo_reused';
  end if;
end;
$$;

-- Tally of one voting round. Votes stay private; callers decide what to show.
create function public.challenge_tally(p_challenge_id uuid)
returns table (eligible integer, legit integer, not_legit integer,
               is_closed boolean, closed_at timestamptz, result text)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_opened timestamptz;
  v_closes timestamptz;
  v_league uuid;
  v_owner uuid;
  v_last timestamptz;
  v_cast integer;
begin
  select ch.opened_at, ch.closes_at, c.league_id, c.user_id
  into v_opened, v_closes, v_league, v_owner
  from public.challenges ch join public.checkins c on c.id = ch.checkin_id
  where ch.id = p_challenge_id;
  if not found then
    return;
  end if;

  select count(*)::int into eligible
  from public.league_members m
  where m.league_id = v_league and m.user_id <> v_owner and m.joined_at <= v_opened;

  select count(*) filter (where v.legit)::int,
         count(*) filter (where not v.legit)::int,
         max(v.voted_at)
  into legit, not_legit, v_last
  from public.challenge_votes v where v.challenge_id = p_challenge_id;
  v_cast := legit + not_legit;

  if v_cast >= eligible then
    is_closed := true;
    closed_at := least(v_closes, v_last);
  elsif public.app_now() >= v_closes then
    is_closed := true;
    closed_at := v_closes;
  else
    is_closed := false;
    closed_at := null;
  end if;

  if not is_closed then
    result := 'open';
  elsif v_cast >= least(2, eligible) and not_legit > legit then
    result := 'rejected';
  elsif v_cast >= least(2, eligible) and legit > not_legit then
    result := 'upheld';
  else
    result := 'stands';
  end if;
  return next;
end;
$$;

-- Where a check-in stands after any challenge rounds.
--   status: clear | challenged | upheld | rejected | appealing
--   counts: whether it earns its point right now
--   is_final / final_legit / decisive: used for trust points
create function public.checkin_state(p_checkin_id uuid)
returns table (status text, counts boolean, is_final boolean, final_legit boolean,
               decisive boolean, appeal_until timestamptz, r1 uuid, r2 uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  t1 record;
  t2 record;
begin
  if p_checkin_id is null then
    return;
  end if;
  select ch.id into r1 from public.challenges ch where ch.checkin_id = p_checkin_id and ch.round = 1;
  select ch.id into r2 from public.challenges ch where ch.checkin_id = p_checkin_id and ch.round = 2;
  appeal_until := null;

  if r1 is null then
    status := 'clear'; counts := true; is_final := false; final_legit := true; decisive := false;
    return next; return;
  end if;

  select * into t1 from public.challenge_tally(r1);
  if t1.result = 'open' then
    status := 'challenged'; counts := true; is_final := false; final_legit := true; decisive := false;
  elsif t1.result in ('upheld', 'stands') then
    status := 'upheld'; counts := true; is_final := true; final_legit := true;
    decisive := t1.result = 'upheld' and t1.eligible >= 3;
  elsif r2 is null then
    appeal_until := t1.closed_at + interval '24 hours';
    status := 'rejected'; counts := false; final_legit := false;
    is_final := public.app_now() >= appeal_until;
    decisive := is_final and t1.eligible >= 3;
  else
    select * into t2 from public.challenge_tally(r2);
    if t2.result = 'open' then
      status := 'appealing'; counts := false; is_final := false; final_legit := false; decisive := false;
    elsif t2.result = 'rejected' then
      status := 'rejected'; counts := false; is_final := true; final_legit := false;
      decisive := t2.eligible >= 3;
    else
      status := 'upheld'; counts := true; is_final := true; final_legit := true;
      decisive := t2.result = 'upheld' and t2.eligible >= 3;
    end if;
  end if;
  return next;
end;
$$;

-- All-time trust points per voter in a league.
create function public.league_trust(p_league_id uuid)
returns table (user_id uuid, trust integer)
language sql
stable
security definer
set search_path = ''
as $$
  with challenged as (
    select c.id from public.checkins c
    where c.league_id = p_league_id
      and exists (select 1 from public.challenges ch where ch.checkin_id = c.id)
  ), finals as (
    select x.id, s.final_legit
    from challenged x cross join lateral public.checkin_state(x.id) s
    where s.is_final and s.decisive
  ), latest_votes as (
    select distinct on (ch.checkin_id, v.voter_id) ch.checkin_id, v.voter_id, v.legit
    from public.challenge_votes v join public.challenges ch on ch.id = v.challenge_id
    where ch.checkin_id in (select f.id from finals f)
    order by ch.checkin_id, v.voter_id, ch.round desc
  )
  select lv.voter_id, count(*)::int
  from latest_votes lv join finals f on f.id = lv.checkin_id
  where lv.legit = f.final_legit
  group by lv.voter_id
$$;

-- One day's habit list for a member.
create function public.day_habits(p_league_id uuid, p_uid uuid, p_date date)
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
           'counts', coalesce(s.counts, false)) order by h.position), '[]'::jsonb)
  from public.league_habits h
  left join public.checkins c
    on c.habit_id = h.id and c.user_id = p_uid and c.checkin_date = p_date
  left join lateral public.checkin_state(c.id) s on true
  where h.league_id = p_league_id
$$;

-- Today (and yesterday while it is still open) ---------------------------
create or replace function public.league_today(p_league_id uuid)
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
  v_habits jsonb := public.day_habits(p_league_id, v_uid, v_today);
  v_grace jsonb := null;
  v_prev jsonb;
begin
  if (v_now at time zone v_tz)::time < time '02:00' then
    v_prev := public.day_habits(p_league_id, v_uid, v_today - 1);
    v_grace := jsonb_build_object(
      'date', v_today - 1,
      'habits', v_prev,
      'points', (select count(*) from jsonb_array_elements(v_prev) e where (e ->> 'counts')::boolean));
  end if;
  return jsonb_build_object(
    'date', v_today,
    'habits', v_habits,
    'points', (select count(*) from jsonb_array_elements(v_habits) e where (e ->> 'counts')::boolean),
    'grace', v_grace
  );
end;
$$;

-- Check in with photo proof. The upload must already be in storage.
create function public.submit_checkin(
  p_league_id uuid, p_habit_id uuid, p_photo_path text, p_photo_hash text,
  p_taken_local timestamp, p_taken_offset_min integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_tz text := public.member_league_tz(p_league_id, v_uid);
  v_now timestamptz := public.app_now();
  v_taken timestamptz;
  v_date date;
  v_checkin uuid;
begin
  if not exists (select 1 from public.league_habits h
                 where h.id = p_habit_id and h.league_id = p_league_id) then
    raise exception 'invalid_habit';
  end if;
  perform public.check_proof_upload(p_league_id, v_uid, p_photo_path, p_photo_hash);
  v_taken := public.proof_taken_at(p_taken_local, p_taken_offset_min, v_tz);
  v_date := public.local_date(v_taken, v_tz);
  if not public.day_is_open(v_date, v_tz, v_now) then
    raise exception 'photo_not_today';
  end if;

  insert into public.checkins (league_id, user_id, habit_id, checkin_date, created_at)
  values (p_league_id, v_uid, p_habit_id, v_date, v_now)
  on conflict (league_id, user_id, habit_id, checkin_date) do nothing
  returning id into v_checkin;
  if v_checkin is null then
    raise exception 'already_checked_in';
  end if;
  insert into public.checkin_proofs (checkin_id, user_id, round, photo_path, photo_hash, taken_at, created_at)
  values (v_checkin, v_uid, 1, p_photo_path, p_photo_hash, v_taken, v_now);
  return public.league_today(p_league_id);
end;
$$;

-- Remove your own check-in while its day is open and nobody has challenged it.
-- Returns league_today plus removed_paths (storage files the caller should delete).
create function public.undo_checkin(p_league_id uuid, p_habit_id uuid, p_date date)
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
    select jsonb_agg(p.photo_path) into v_paths from public.checkin_proofs p where p.checkin_id = v_id;
    delete from public.checkins c where c.id = v_id;
  end if;
  return public.league_today(p_league_id)
         || jsonb_build_object('removed_paths', coalesce(v_paths, '[]'::jsonb));
end;
$$;

-- Challenges -------------------------------------------------------------
create function public.challenge_checkin(p_checkin_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_now timestamptz := public.app_now();
  v_owner uuid;
  v_created timestamptz;
  v_id uuid;
begin
  select c.user_id, c.created_at into v_owner, v_created
  from public.checkins c
  where c.id = p_checkin_id
    and exists (select 1 from public.league_members m
                where m.league_id = c.league_id and m.user_id = v_uid);
  if not found then
    raise exception 'invalid_checkin';
  end if;
  if v_owner = v_uid then
    raise exception 'cannot_challenge_own';
  end if;
  if exists (select 1 from public.challenges ch where ch.checkin_id = p_checkin_id) then
    raise exception 'already_challenged';
  end if;
  if v_now > v_created + interval '48 hours' then
    raise exception 'challenge_window_closed';
  end if;

  insert into public.challenges (checkin_id, round, opened_by, opened_at, closes_at)
  values (p_checkin_id, 1, v_uid, v_now, v_now + interval '48 hours')
  returning id into v_id;
  -- Challenging is a "not legit" vote.
  insert into public.challenge_votes (challenge_id, voter_id, legit, voted_at)
  values (v_id, v_uid, false, v_now);
  return v_id;
end;
$$;

-- Blind vote; can be changed while the round is open.
create function public.cast_vote(p_challenge_id uuid, p_legit boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_owner uuid;
  v_opened timestamptz;
  v_joined timestamptz;
begin
  select c.user_id, ch.opened_at, m.joined_at into v_owner, v_opened, v_joined
  from public.challenges ch
  join public.checkins c on c.id = ch.checkin_id
  join public.league_members m on m.league_id = c.league_id and m.user_id = v_uid
  where ch.id = p_challenge_id;
  if not found or p_legit is null then
    raise exception 'invalid_challenge';
  end if;
  if v_owner = v_uid then
    raise exception 'cannot_vote_own';
  end if;
  if v_joined > v_opened then
    raise exception 'not_eligible';
  end if;
  if (select t.result from public.challenge_tally(p_challenge_id) t) <> 'open' then
    raise exception 'voting_closed';
  end if;
  insert into public.challenge_votes (challenge_id, voter_id, legit, voted_at)
  values (p_challenge_id, v_uid, p_legit, public.app_now())
  on conflict (challenge_id, voter_id)
  do update set legit = excluded.legit, voted_at = excluded.voted_at;
end;
$$;

-- One appeal per rejected check-in, within 24h, with a same-day photo.
create function public.appeal_checkin(
  p_checkin_id uuid, p_photo_path text, p_photo_hash text,
  p_taken_local timestamp, p_taken_offset_min integer, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_now timestamptz := public.app_now();
  v_league uuid;
  v_date date;
  v_tz text;
  v_state record;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_taken timestamptz;
begin
  select c.league_id, c.checkin_date, l.time_zone into v_league, v_date, v_tz
  from public.checkins c join public.leagues l on l.id = c.league_id
  where c.id = p_checkin_id and c.user_id = v_uid;
  if not found then
    raise exception 'invalid_checkin';
  end if;
  select * into v_state from public.checkin_state(p_checkin_id);
  if v_state.status <> 'rejected' or v_state.r2 is not null or v_now >= v_state.appeal_until then
    raise exception 'cannot_appeal';
  end if;
  if char_length(v_note) > 280 then
    raise exception 'invalid_note';
  end if;
  perform public.check_proof_upload(v_league, v_uid, p_photo_path, p_photo_hash);
  v_taken := public.proof_taken_at(p_taken_local, p_taken_offset_min, v_tz);
  if public.local_date(v_taken, v_tz) <> v_date then
    raise exception 'photo_wrong_day';
  end if;

  insert into public.checkin_proofs (checkin_id, user_id, round, photo_path, photo_hash, taken_at, note, created_at)
  values (p_checkin_id, v_uid, 2, p_photo_path, p_photo_hash, v_taken, v_note, v_now);
  insert into public.challenges (checkin_id, round, opened_by, opened_at, closes_at)
  values (p_checkin_id, 2, v_uid, v_now, v_now + interval '48 hours');
end;
$$;

-- Proof feed: the last 7 league days of check-ins, with proof and voting state.
-- Tallies are only included once a round has closed.
create function public.league_feed(p_league_id uuid)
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

-- Standings: rejected check-ins don't count; trust is reported per member ---
create or replace function public.standings_on(p_league_id uuid, p_on date)
returns table (user_id uuid, display_name text, points integer, rank integer)
language sql
stable
security definer
set search_path = ''
as $$
  with pts as (
    select m.user_id, m.joined_at, p.display_name,
           (select count(*)::int
            from public.checkins c
            cross join lateral public.checkin_state(c.id) s
            where c.league_id = m.league_id and c.user_id = m.user_id
              and c.checkin_date between public.week_start(p_on)
                                     and public.week_start(p_on) + 6
              and s.counts) as points
    from public.league_members m
    join public.profiles p on p.id = m.user_id
    where m.league_id = p_league_id
  )
  select pts.user_id, pts.display_name, pts.points,
         (rank() over (order by pts.points desc))::int
  from pts
  order by pts.points desc, pts.joined_at, pts.user_id;
$$;

create or replace function public.league_standings(p_league_id uuid)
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
  v_start date := public.week_start(v_today);
begin
  return jsonb_build_object(
    'week_start', v_start,
    'week_end', v_start + 6,
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
               'user_id', s.user_id, 'display_name', s.display_name,
               'points', s.points, 'rank', s.rank,
               'trust', coalesce(tr.trust, 0),
               'is_me', s.user_id = v_uid) order by s.ord)
      from public.standings_on(p_league_id, v_today)
             with ordinality as s(user_id, display_name, points, rank, ord)
      left join public.league_trust(p_league_id) tr on tr.user_id = s.user_id), '[]'::jsonb)
  );
end;
$$;

-- Photos without proof are no longer accepted.
drop function public.set_checkin(uuid, uuid, boolean);

-- Storage: private "proofs" bucket ---------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('proofs', 'proofs', false, 3145728, array['image/jpeg'])
on conflict (id) do nothing;

-- Policy helpers (run as the caller; definer so they can read memberships).
create function public.proof_can_upload(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- CASE guards the uuid cast: AND does not promise evaluation order.
  select case when public.proof_path_ok(p_name) then
           split_part(p_name, '/', 2) = auth.uid()::text
           and exists (select 1 from public.league_members m
                       where m.league_id = split_part(p_name, '/', 1)::uuid
                         and m.user_id = auth.uid())
         else false end
$$;

create function public.proof_can_read(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case when public.proof_path_ok(p_name) then
           exists (select 1 from public.league_members m
                   where m.league_id = split_part(p_name, '/', 1)::uuid
                     and m.user_id = auth.uid())
         else false end
$$;

-- Only your own files, and only once no check-in references them
-- (so evidence under review can't be deleted).
create function public.proof_can_delete(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.proof_path_ok(p_name)
     and split_part(p_name, '/', 2) = auth.uid()::text
     and not exists (select 1 from public.checkin_proofs p where p.photo_path = p_name)
$$;

create policy proofs_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'proofs' and public.proof_can_upload(name));
create policy proofs_select on storage.objects
  for select to authenticated
  using (bucket_id = 'proofs' and public.proof_can_read(name));
create policy proofs_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'proofs' and public.proof_can_delete(name));

-- Grants -----------------------------------------------------------------
revoke all on function
  public.app_now(), public.member_league_tz(uuid, uuid),
  public.day_is_open(date, text, timestamptz),
  public.proof_taken_at(timestamp, integer, text), public.proof_path_ok(text),
  public.check_proof_upload(uuid, uuid, text, text),
  public.challenge_tally(uuid), public.checkin_state(uuid),
  public.league_trust(uuid), public.day_habits(uuid, uuid, date)
  from public, anon, authenticated;

revoke all on function
  public.submit_checkin(uuid, uuid, text, text, timestamp, integer),
  public.undo_checkin(uuid, uuid, date),
  public.challenge_checkin(uuid), public.cast_vote(uuid, boolean),
  public.appeal_checkin(uuid, text, text, timestamp, integer, text),
  public.league_feed(uuid),
  public.proof_can_upload(text), public.proof_can_read(text), public.proof_can_delete(text)
  from public, anon;
grant execute on function
  public.submit_checkin(uuid, uuid, text, text, timestamp, integer),
  public.undo_checkin(uuid, uuid, date),
  public.challenge_checkin(uuid), public.cast_vote(uuid, boolean),
  public.appeal_checkin(uuid, text, text, timestamp, integer, text),
  public.league_feed(uuid),
  public.proof_can_upload(text), public.proof_can_read(text), public.proof_can_delete(text)
  to authenticated;
