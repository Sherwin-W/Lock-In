-- Habit League: tables, constraints, row-level security.
-- All writes go through the SECURITY DEFINER functions in the next migration;
-- the browser/session role only gets the narrow SELECT/UPDATE grants below.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 40),
  created_at timestamptz not null default now()
);

create table public.leagues (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  time_zone text not null,
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);

create table public.league_members (
  league_id uuid not null references public.leagues (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (league_id, user_id)
);
create index league_members_user_idx on public.league_members (user_id);

create table public.league_habits (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues (id) on delete cascade,
  label text not null check (char_length(btrim(label)) between 1 and 40),
  position smallint not null check (position between 1 and 5),
  unique (league_id, position),
  unique (id, league_id)
);

create table public.checkins (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null,
  user_id uuid not null,
  habit_id uuid not null,
  checkin_date date not null,
  created_at timestamptz not null default now(),
  foreign key (league_id, user_id)
    references public.league_members (league_id, user_id) on delete cascade,
  foreign key (habit_id, league_id)
    references public.league_habits (id, league_id) on delete cascade,
  unique (league_id, user_id, habit_id, checkin_date)
);
create index checkins_league_date_idx on public.checkins (league_id, checkin_date);

create table public.league_invites (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues (id) on delete cascade,
  created_by uuid not null references public.profiles (id),
  -- 244 bits of randomness (two v4 UUIDs, dashes stripped)
  token text not null unique
    default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index league_invites_league_idx on public.league_invites (league_id);

-- Profile row for every new auth user. Display name comes from sign-up metadata.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(btrim(coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(split_part(new.email, '@', 1), ''),
      'Player'
    )), 40)
  );
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Membership test used by policies and functions (bypasses RLS to avoid recursion).
create function public.is_league_member(p_league_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.league_members m
    where m.league_id = p_league_id and m.user_id = auth.uid()
  );
$$;
revoke all on function public.is_league_member(uuid) from public, anon;
grant execute on function public.is_league_member(uuid) to authenticated;

-- Row-level security ------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.leagues enable row level security;
alter table public.league_members enable row level security;
alter table public.league_habits enable row level security;
alter table public.checkins enable row level security;
alter table public.league_invites enable row level security;

revoke all on public.profiles, public.leagues, public.league_members,
  public.league_habits, public.checkins, public.league_invites
  from public, anon, authenticated;

-- Own profile only; other members' names reach the client via league_standings().
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = auth.uid());
create policy profiles_update_own on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

grant select on public.leagues to authenticated;
create policy leagues_select_member on public.leagues
  for select to authenticated using (public.is_league_member(id));

-- A member sees only their own membership rows (the roster is exposed via aggregate).
grant select on public.league_members to authenticated;
create policy members_select_own on public.league_members
  for select to authenticated using (user_id = auth.uid());

grant select on public.league_habits to authenticated;
create policy habits_select_member on public.league_habits
  for select to authenticated using (public.is_league_member(league_id));

-- Personal history is owner-only and read-only from the client.
grant select on public.checkins to authenticated;
create policy checkins_select_own on public.checkins
  for select to authenticated using (user_id = auth.uid());

-- Invite tokens are visible only to the member who created them.
grant select on public.league_invites to authenticated;
create policy invites_select_owner on public.league_invites
  for select to authenticated using (created_by = auth.uid());
