-- Bounded encouragement and one upcoming plan per league. No external messages.
create table public.league_cheers (
  league_id uuid not null references public.leagues(id) on delete cascade,
  sender_id uuid not null,
  recipient_id uuid not null,
  sent_date date not null,
  primary key (league_id, sender_id, recipient_id, sent_date),
  foreign key (league_id, sender_id) references public.league_members(league_id,user_id) on delete cascade,
  foreign key (league_id, recipient_id) references public.league_members(league_id,user_id) on delete cascade,
  check (sender_id <> recipient_id)
);
create table public.league_plans (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  habit_id uuid not null,
  starts_at timestamptz not null,
  created_by uuid not null,
  cancelled_at timestamptz,
  foreign key (habit_id, league_id) references public.league_habits(id,league_id),
  foreign key (league_id, created_by) references public.league_members(league_id,user_id)
);
create table public.plan_members (
  plan_id uuid not null references public.league_plans(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (plan_id, user_id)
);
alter table public.league_cheers enable row level security;
alter table public.league_plans enable row level security;
alter table public.plan_members enable row level security;
revoke all on public.league_cheers, public.league_plans, public.plan_members from public, anon, authenticated;

create function public.league_social(p_league_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := public.require_user(); v_today date; v_plan jsonb;
begin
  select public.local_date(now(), l.time_zone) into v_today from public.leagues l
  where l.id = p_league_id and public.is_league_member(l.id);
  if not found then raise exception 'not_a_member'; end if;
  select jsonb_build_object(
    'id', p.id, 'label', h.label, 'starts_at', p.starts_at, 'is_creator', p.created_by = v_uid,
    'participants', coalesce((select jsonb_agg(jsonb_build_object('user_id', m.user_id,
      'display_name', pr.display_name, 'is_me', m.user_id = v_uid) order by m.user_id)
      from public.plan_members m join public.profiles pr on pr.id = m.user_id where m.plan_id = p.id), '[]'::jsonb)
  ) into v_plan from public.league_plans p join public.league_habits h on h.id = p.habit_id
  where p.league_id = p_league_id and p.cancelled_at is null and p.starts_at > now() - interval '2 hours'
  order by p.starts_at limit 1;
  return jsonb_build_object(
    'sent', coalesce((select jsonb_agg(c.recipient_id) from public.league_cheers c
      where c.league_id = p_league_id and c.sender_id = v_uid and c.sent_date = v_today), '[]'::jsonb),
    'received', coalesce((select jsonb_agg(p.display_name order by p.display_name) from public.league_cheers c
      join public.profiles p on p.id = c.sender_id
      where c.league_id = p_league_id and c.recipient_id = v_uid and c.sent_date = v_today), '[]'::jsonb),
    'plan', v_plan
  );
end;
$$;

create function public.send_cheer(p_league_id uuid, p_recipient_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.require_user(); v_today date;
begin
  select public.local_date(now(), l.time_zone) into v_today from public.leagues l
  where l.id = p_league_id and public.is_league_member(l.id);
  if not found then raise exception 'not_a_member'; end if;
  if p_recipient_id = v_uid or not exists (select 1 from public.league_members m
    where m.league_id = p_league_id and m.user_id = p_recipient_id) then raise exception 'invalid_recipient'; end if;
  insert into public.league_cheers values (p_league_id, v_uid, p_recipient_id, v_today) on conflict do nothing;
  return public.league_social(p_league_id);
end;
$$;

create function public.make_plan(p_league_id uuid, p_habit_id uuid, p_local_time timestamp)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.require_user(); v_tz text; v_start timestamptz; v_plan uuid;
begin
  -- Serialize plans so two friends cannot create overlapping active plans.
  select l.time_zone into v_tz from public.leagues l
  where l.id = p_league_id and public.is_league_member(l.id) for update;
  if not found then raise exception 'not_a_member'; end if;
  if not exists (select 1 from public.league_habits h where h.id = p_habit_id and h.league_id = p_league_id)
    then raise exception 'invalid_habit'; end if;
  v_start := p_local_time at time zone v_tz;
  if v_start is null or v_start <= now() or v_start > now() + interval '7 days'
    or (v_start at time zone v_tz) <> p_local_time then raise exception 'invalid_plan_time'; end if;
  if exists (select 1 from public.league_plans p where p.league_id = p_league_id
    and p.cancelled_at is null and p.starts_at > now() - interval '2 hours') then raise exception 'plan_exists'; end if;
  insert into public.league_plans(league_id,habit_id,starts_at,created_by)
    values (p_league_id,p_habit_id,v_start,v_uid) returning id into v_plan;
  insert into public.plan_members values (v_plan,v_uid);
  return public.league_social(p_league_id);
end;
$$;

create function public.respond_to_plan(p_plan_id uuid, p_join boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.require_user(); v_league uuid;
begin
  select p.league_id into v_league from public.league_plans p where p.id = p_plan_id
    and p.cancelled_at is null and p.starts_at > now() - interval '2 hours'
    and public.is_league_member(p.league_id) for update;
  if not found then raise exception 'plan_unavailable'; end if;
  if p_join is null then raise exception 'plan_unavailable'; end if;
  if p_join then insert into public.plan_members values (p_plan_id,v_uid) on conflict do nothing;
  else delete from public.plan_members where plan_id = p_plan_id and user_id = v_uid; end if;
  return public.league_social(v_league);
end;
$$;

create function public.cancel_plan(p_plan_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.require_user(); v_league uuid;
begin
  update public.league_plans set cancelled_at = now() where id = p_plan_id and created_by = v_uid
    and public.is_league_member(league_id) returning league_id into v_league;
  if not found then raise exception 'not_plan_creator'; end if;
  return public.league_social(v_league);
end;
$$;

create or replace function public.league_week(p_league_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_tz text;
begin
  perform public.require_user();
  select l.time_zone into v_tz from public.leagues l where l.id = p_league_id and public.is_league_member(l.id);
  if not found then raise exception 'not_a_member'; end if;
  return public.league_week_on(p_league_id, public.local_date(now(), v_tz)) ||
    jsonb_build_object('social', public.league_social(p_league_id));
end;
$$;
revoke all on function public.league_social(uuid), public.send_cheer(uuid,uuid),
  public.make_plan(uuid,uuid,timestamp), public.respond_to_plan(uuid,boolean), public.cancel_plan(uuid) from public, anon;
grant execute on function public.league_social(uuid), public.send_cheer(uuid,uuid),
  public.make_plan(uuid,uuid,timestamp), public.respond_to_plan(uuid,boolean), public.cancel_plan(uuid) to authenticated;
