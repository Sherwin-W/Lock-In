-- Daily reminders by web push.
--
-- One row per device (push endpoint). A device can ask for:
--  * a daily reminder at a local time, sent only if you haven't checked in
--    (or taken a rest day) anywhere today;
--  * a "last call" between 1 and 2 am if yesterday is still empty, before the
--    2 am cutoff.
-- /api/cron/reminders calls claim_due_reminders() every ~15 minutes with the
-- service role, sends the pushes, and drops endpoints the push service rejects.

-- Real Supabase has this role; the local stand-in may not.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin;
  end if;
end $$;

create table public.push_subscriptions (
  endpoint text primary key check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  user_id uuid not null references public.profiles (id) on delete cascade,
  p256dh text not null check (char_length(p256dh) between 1 and 200),
  auth text not null check (char_length(auth) between 1 and 100),
  time_zone text not null,
  remind_at time,
  last_call boolean not null default false,
  last_reminded_on date,
  last_call_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from public, anon, authenticated;

-- Save this device's reminder settings. Nothing on (no time, no last call)
-- forgets the device.
create function public.save_reminders(
  p_endpoint text, p_p256dh text, p_auth text, p_time_zone text, p_remind_at time, p_last_call boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := public.require_user();
begin
  if p_time_zone is null or not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = p_time_zone) then
    raise exception 'invalid_time_zone';
  end if;
  if p_endpoint is null or p_endpoint !~ '^https://' or char_length(p_endpoint) > 1000
     or coalesce(char_length(p_p256dh), 0) not between 1 and 200 or coalesce(char_length(p_auth), 0) not between 1 and 100 then
    raise exception 'invalid_subscription';
  end if;
  if p_remind_at is null and not coalesce(p_last_call, false) then
    delete from public.push_subscriptions where endpoint = p_endpoint;
    return jsonb_build_object('remind_at', null, 'last_call', false);
  end if;
  -- The same phone signed in as someone else takes the device over.
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth, time_zone, remind_at, last_call)
  values (p_endpoint, v_uid, p_p256dh, p_auth, p_time_zone, p_remind_at, coalesce(p_last_call, false))
  on conflict (endpoint) do update set
    user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, time_zone = excluded.time_zone,
    remind_at = excluded.remind_at, last_call = excluded.last_call, updated_at = now(),
    last_reminded_on = case when public.push_subscriptions.user_id = excluded.user_id then public.push_subscriptions.last_reminded_on end;
  return jsonb_build_object('remind_at', to_char(p_remind_at, 'HH24:MI'), 'last_call', coalesce(p_last_call, false));
end;
$$;

-- This device's settings, or null when it has none (or belongs to someone else).
create function public.my_reminders(p_endpoint text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('remind_at', to_char(s.remind_at, 'HH24:MI'), 'last_call', s.last_call)
  from public.push_subscriptions s
  where s.endpoint = p_endpoint and s.user_id = public.require_user()
$$;

-- Did the user check in, or rest, on their local day `p_day_offset` days ago, in any league?
create function public.showed_up(p_user_id uuid, p_now timestamptz, p_day_offset int)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.league_members m join public.leagues l on l.id = m.league_id
    where m.user_id = p_user_id and (
      exists (select 1 from public.checkins c where c.league_id = m.league_id and c.user_id = p_user_id
              and c.checkin_date = public.local_date(p_now, l.time_zone) - p_day_offset)
      or exists (select 1 from public.rest_days r where r.league_id = m.league_id and r.user_id = p_user_id
                 and r.rest_date = public.local_date(p_now, l.time_zone) - p_day_offset)))
$$;

-- Marks and returns the pushes due now. Each one is claimed once per local
-- day, so a retried or overlapping run never sends twice. Service role only.
create function public.claim_due_reminders(p_now timestamptz default now())
returns table (endpoint text, p256dh text, auth text, kind text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with daily as (
    update public.push_subscriptions s
    set last_reminded_on = (p_now at time zone s.time_zone)::date
    where s.remind_at is not null
      and (p_now at time zone s.time_zone)::time >= s.remind_at
      and (p_now at time zone s.time_zone)::time - s.remind_at < interval '3 hours'
      and (s.last_reminded_on is null or s.last_reminded_on < (p_now at time zone s.time_zone)::date)
      and exists (select 1 from public.league_members m where m.user_id = s.user_id)
      and not public.showed_up(s.user_id, p_now, 0)
    returning s.endpoint, s.p256dh, s.auth, 'daily'::text as kind
  ), last_call as (
    update public.push_subscriptions s
    set last_call_on = (p_now at time zone s.time_zone)::date
    where s.last_call
      and (p_now at time zone s.time_zone)::time >= time '01:00'
      and (p_now at time zone s.time_zone)::time < time '02:00'
      and (s.last_call_on is null or s.last_call_on < (p_now at time zone s.time_zone)::date)
      and exists (select 1 from public.league_members m where m.user_id = s.user_id)
      and not public.showed_up(s.user_id, p_now, 1)
    returning s.endpoint, s.p256dh, s.auth, 'last_call'::text as kind
  )
  select * from daily union all select * from last_call;
end;
$$;

-- The push service said this device is gone.
create function public.forget_push_endpoint(p_endpoint text)
returns void
language sql
security definer
set search_path = ''
as $$ delete from public.push_subscriptions where endpoint = p_endpoint $$;

revoke all on function
  public.save_reminders(text, text, text, text, time, boolean), public.my_reminders(text),
  public.showed_up(uuid, timestamptz, int), public.claim_due_reminders(timestamptz), public.forget_push_endpoint(text)
  from public, anon, authenticated;
grant execute on function public.save_reminders(text, text, text, text, time, boolean), public.my_reminders(text) to authenticated;
grant execute on function public.claim_due_reminders(timestamptz), public.forget_push_endpoint(text) to service_role;
