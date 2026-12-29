-- Profile tab, host controls and photo thumbs.
--
--  * profiles.hexagon_public: league members may view your hexagon unless off.
--  * habit_pillars: each person's choice of pillar for a habit (was device-only).
--  * stats_for(league, user) powers my_stats() and member_stats().
--  * Hosts can transfer a league to another member (invite link moves with it)
--    or delete it; deletion lists the proof photos so the host can remove the
--    files through Storage, which a temporary grant allows.
--  * proof_reactions: members thumb a check-in photo up or down. A signal for
--    the league only; it does not change points.

alter table public.profiles add column hexagon_public boolean not null default true;

create table public.habit_pillars (
  user_id uuid not null references public.profiles (id) on delete cascade,
  habit_id uuid not null references public.league_habits (id) on delete cascade,
  pillar text not null check (pillar in ('body', 'mind', 'rest', 'craft')),
  primary key (user_id, habit_id)
);

create table public.proof_reactions (
  checkin_id uuid not null references public.checkins (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  vote smallint not null check (vote in (-1, 1)),
  created_at timestamptz not null default now(),
  primary key (checkin_id, user_id)
);

-- Proof files of a deleted league that its former host may remove from Storage.
create table public.deleted_proof_paths (
  path text primary key,
  deleted_by uuid not null references public.profiles (id) on delete cascade,
  deleted_at timestamptz not null default now()
);

alter table public.habit_pillars enable row level security;
alter table public.proof_reactions enable row level security;
alter table public.deleted_proof_paths enable row level security;
revoke all on public.habit_pillars, public.proof_reactions, public.deleted_proof_paths
  from public, anon, authenticated;

-- Stats --------------------------------------------------------------------
create function public.stats_for(p_league_id uuid, p_uid uuid)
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
        'pillar', (select hp.pillar from public.habit_pillars hp where hp.user_id = v_uid and hp.habit_id = h.id),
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


create or replace function public.my_stats(p_league_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select public.stats_for(p_league_id, public.require_user())
         || jsonb_build_object('hexagon_public',
              (select p.hexagon_public from public.profiles p where p.id = auth.uid()))
$$;

-- Another member's stats, if they share their hexagon (or it's you).
create function public.member_stats(p_league_id uuid, p_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_public boolean;
  v_name text;
begin
  perform public.member_league_tz(p_league_id, v_uid);
  select p.hexagon_public, p.display_name into v_public, v_name
  from public.profiles p
  join public.league_members m on m.user_id = p.id and m.league_id = p_league_id
  where p.id = p_user_id;
  if not found then
    raise exception 'invalid_member';
  end if;
  if not v_public and p_user_id <> v_uid then
    raise exception 'stats_private';
  end if;
  return public.stats_for(p_league_id, p_user_id) || jsonb_build_object('display_name', v_name);
end;
$$;

create function public.set_habit_pillar(p_habit_id uuid, p_pillar text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
begin
  if not exists (select 1 from public.league_habits h
                 join public.league_members m on m.league_id = h.league_id and m.user_id = v_uid
                 where h.id = p_habit_id) then
    raise exception 'invalid_habit';
  end if;
  if p_pillar is null then
    delete from public.habit_pillars where user_id = v_uid and habit_id = p_habit_id;
  elsif p_pillar in ('body', 'mind', 'rest', 'craft') then
    insert into public.habit_pillars values (v_uid, p_habit_id, p_pillar)
    on conflict (user_id, habit_id) do update set pillar = excluded.pillar;
  else
    raise exception 'invalid_pillar';
  end if;
end;
$$;

create function public.set_hexagon_public(p_public boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
begin
  if p_public is null then
    raise exception 'invalid_setting';
  end if;
  update public.profiles set hexagon_public = p_public where id = v_uid;
  return p_public;
end;
$$;

-- Host controls --------------------------------------------------------------
create function public.transfer_league(p_league_id uuid, p_new_owner uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
begin
  if not exists (select 1 from public.leagues l where l.id = p_league_id and l.created_by = v_uid) then
    raise exception 'not_league_owner';
  end if;
  if p_new_owner is null or p_new_owner = v_uid
     or not exists (select 1 from public.league_members m
                    where m.league_id = p_league_id and m.user_id = p_new_owner) then
    raise exception 'invalid_member';
  end if;
  update public.leagues set created_by = p_new_owner where id = p_league_id;
  -- The live invite link belongs to the new host (only its creator can see it).
  update public.league_invites set created_by = p_new_owner
  where league_id = p_league_id and revoked_at is null;
end;
$$;

-- Typing the league's name confirms. Returns the proof files to remove.
create function public.delete_league(p_league_id uuid, p_confirm text)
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
    select p.photo_path from public.checkin_proofs p
    join public.checkins c on c.id = p.checkin_id
    where c.league_id = p_league_id
  ), kept as (
    insert into public.deleted_proof_paths (path, deleted_by)
    select photo_path, v_uid from paths
    on conflict (path) do update set deleted_by = excluded.deleted_by
    returning path
  )
  select coalesce(jsonb_agg(path), '[]'::jsonb) into v_paths from kept;
  delete from public.leagues where id = p_league_id;
  return jsonb_build_object('removed_paths', v_paths);
end;
$$;

-- After the files are gone from Storage, drop the temporary grants.
create function public.forget_deleted_paths(p_paths text[])
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.deleted_proof_paths d
  where d.deleted_by = auth.uid() and d.path = any(p_paths)
$$;

-- Own unused files, or files of a league you just deleted.
create or replace function public.proof_can_delete(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.proof_path_ok(p_name) and (
    (split_part(p_name, '/', 2) = auth.uid()::text
     and not exists (select 1 from public.checkin_proofs p where p.photo_path = p_name))
    or exists (select 1 from public.deleted_proof_paths d
               where d.path = p_name and d.deleted_by = auth.uid()))
$$;

-- A delete must also be able to see the rows, so the read rule gets the same grant.
create or replace function public.proof_can_read(p_name text)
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
           or exists (select 1 from public.deleted_proof_paths d
                      where d.path = p_name and d.deleted_by = auth.uid())
         else false end
$$;

-- Photo thumbs -----------------------------------------------------------------
-- vote 1 = thumbs up, -1 = thumbs down, 0/null = clear. Not on your own photo.
create function public.react_to_proof(p_checkin_id uuid, p_vote integer)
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
  if coalesce(p_vote, 0) = 0 then
    delete from public.proof_reactions where checkin_id = p_checkin_id and user_id = v_uid;
  elsif p_vote in (-1, 1) then
    insert into public.proof_reactions (checkin_id, user_id, vote) values (p_checkin_id, v_uid, p_vote)
    on conflict (checkin_id, user_id) do update set vote = excluded.vote, created_at = now();
  else
    raise exception 'invalid_vote';
  end if;
  return jsonb_build_object(
    'up', (select count(*) from public.proof_reactions r where r.checkin_id = p_checkin_id and r.vote = 1),
    'down', (select count(*) from public.proof_reactions r where r.checkin_id = p_checkin_id and r.vote = -1),
    'mine', (select r.vote from public.proof_reactions r where r.checkin_id = p_checkin_id and r.user_id = v_uid));
end;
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

-- Grants -------------------------------------------------------------------------
revoke all on function public.stats_for(uuid, uuid) from public, anon, authenticated;
revoke all on function
  public.member_stats(uuid, uuid), public.set_habit_pillar(uuid, text), public.set_hexagon_public(boolean),
  public.transfer_league(uuid, uuid), public.delete_league(uuid, text), public.forget_deleted_paths(text[]),
  public.react_to_proof(uuid, integer)
  from public, anon;
grant execute on function
  public.member_stats(uuid, uuid), public.set_habit_pillar(uuid, text), public.set_hexagon_public(boolean),
  public.transfer_league(uuid, uuid), public.delete_league(uuid, text), public.forget_deleted_paths(text[]),
  public.react_to_proof(uuid, integer)
  to authenticated;
