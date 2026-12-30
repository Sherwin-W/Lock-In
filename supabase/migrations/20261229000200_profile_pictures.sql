-- Profile pictures.
--
--  * Private "avatars" bucket, separate from "proofs". Files are named
--    <user_id>/<random uuid>.webp|jpg and never overwritten, so a new picture
--    always has a new address.
--  * profiles.avatar_path holds the current file's path (never a URL).
--  * You can add and delete files only in your own folder, and never delete the
--    one in use. People who share a league with you can read your current
--    picture; earlier ones are visible only to you.
--
-- Additive: no existing rows, tables or functions change. Until it is applied
-- the app shows initials for everyone.

alter table public.profiles add column avatar_path text
  constraint profiles_avatar_path_check check (
    avatar_path is null or (
      split_part(avatar_path, '/', 1) = id::text
      and avatar_path ~ '^[0-9a-f-]{36}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg)$'
    ));
-- No update grant: the column changes only through set_avatar().

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 524288, array['image/webp', 'image/jpeg'])
on conflict (id) do nothing;

-- Is this a well-formed picture path in the caller's own folder?
create function public.avatar_is_own(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    p_name ~ '^[0-9a-f-]{36}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg)$'
    and split_part(p_name, '/', 1) = auth.uid()::text, false)
$$;

create function public.shares_league(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.league_members mine
    join public.league_members theirs on theirs.league_id = mine.league_id
    where mine.user_id = auth.uid() and theirs.user_id = p_user_id)
$$;

create function public.avatar_can_read(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.avatar_is_own(p_name) or exists (
    select 1 from public.profiles p
    where p.id::text = split_part(p_name, '/', 1)
      and p.avatar_path = p_name and public.shares_league(p.id))
$$;

create function public.avatar_can_delete(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.avatar_is_own(p_name)
     and not exists (select 1 from public.profiles p where p.id = auth.uid() and p.avatar_path = p_name)
$$;

-- No update policy: files are replaced by adding a new one.
create policy avatars_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and public.avatar_is_own(name));
create policy avatars_select on storage.objects
  for select to authenticated
  using (bucket_id = 'avatars' and public.avatar_can_read(name));
create policy avatars_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and public.avatar_can_delete(name));

-- Point the caller's profile at an uploaded file, or at nothing (null).
-- Returns {obsolete}: files the caller should now delete. That is the previous
-- picture plus leftovers of failed uploads; the 10 minutes protect an upload
-- still in progress on another device.
create function public.set_avatar(p_path text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_old text;
begin
  if p_path is not null and (
       not public.avatar_is_own(p_path)
       or not exists (select 1 from storage.objects o where o.bucket_id = 'avatars' and o.name = p_path)) then
    raise exception 'invalid_avatar';
  end if;
  select p.avatar_path into v_old from public.profiles p where p.id = v_uid for update;
  update public.profiles set avatar_path = p_path where id = v_uid;
  return jsonb_build_object('obsolete', (
    select coalesce(jsonb_agg(o.name), '[]'::jsonb) from storage.objects o
    where o.bucket_id = 'avatars' and o.name like v_uid::text || '/%'
      and o.name is distinct from p_path
      and (o.name = v_old or o.created_at < now() - interval '10 minutes')));
end;
$$;

-- Current pictures of the caller and everyone who shares a league with them.
create function public.visible_avatars()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('user_id', p.id, 'path', p.avatar_path)), '[]'::jsonb)
  from public.profiles p
  where p.avatar_path is not null
    and (p.id = auth.uid() or public.shares_league(p.id))
$$;

revoke all on function
  public.avatar_is_own(text), public.shares_league(uuid),
  public.avatar_can_read(text), public.avatar_can_delete(text),
  public.set_avatar(text), public.visible_avatars()
  from public, anon, authenticated;
-- The avatar_* helpers are callable because storage policies run as the caller.
grant execute on function
  public.avatar_is_own(text), public.avatar_can_read(text), public.avatar_can_delete(text),
  public.set_avatar(text), public.visible_avatars()
  to authenticated;
