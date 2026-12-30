-- Real messaging: a group chat per league and direct messages between people
-- who share a league.
--
-- Everything goes through security-definer functions, like the rest of the
-- app; the tables are closed to clients. For live updates, a trigger sends a
-- content-free Realtime broadcast ("something new") on topic
-- chat:<conversation id>. Conversation ids are random and only members learn
-- them; the app then fetches messages through these functions.
--
-- Rules:
--  * League chat: current league members only. Leaving cuts off access; the
--    messages stay, under the sender's name.
--  * Direct messages: only while you share a league and neither has blocked
--    the other. History stays readable afterwards.
--  * At most 20 messages a minute per person. Your own messages can be deleted.
--  * Anyone can report a message they can see; reports wait in a table.

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  league_id uuid unique references public.leagues (id) on delete cascade,
  dm_key text unique,
  created_at timestamptz not null default now(),
  last_message_at timestamptz,
  check ((league_id is null) <> (dm_key is null))
);

create table public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  primary key (conversation_id, user_id)
);
create index conversation_members_user_idx on public.conversation_members (user_id);

create table public.conversation_reads (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  body text check (body is null or char_length(body) between 1 and 1000),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  check ((deleted_at is null) = (body is not null))
);
create index messages_conversation_idx on public.messages (conversation_id, created_at desc);
create index messages_sender_idx on public.messages (sender_id, created_at desc);

create table public.user_blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table public.message_reports (
  message_id uuid not null references public.messages (id) on delete cascade,
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  reason text check (reason is null or char_length(reason) <= 300),
  created_at timestamptz not null default now(),
  primary key (message_id, reporter_id)
);

alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.conversation_reads enable row level security;
alter table public.messages enable row level security;
alter table public.user_blocks enable row level security;
alter table public.message_reports enable row level security;
revoke all on public.conversations, public.conversation_members, public.conversation_reads,
  public.messages, public.user_blocks, public.message_reports from public, anon, authenticated;

-- Push setting for new messages, per device.
alter table public.push_subscriptions add column messages boolean not null default false;

-- Helpers ----------------------------------------------------------------------
create function public.shares_league(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.league_members a join public.league_members b on b.league_id = a.league_id
                 where a.user_id = p_a and b.user_id = p_b)
$$;

create function public.blocked_between(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.user_blocks
                 where (blocker_id = p_a and blocked_id = p_b) or (blocker_id = p_b and blocked_id = p_a))
$$;

create function public.can_read_conversation(p_conversation_id uuid, p_uid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversations c
    where c.id = p_conversation_id and (
      (c.league_id is not null and exists (select 1 from public.league_members m where m.league_id = c.league_id and m.user_id = p_uid))
      or exists (select 1 from public.conversation_members cm where cm.conversation_id = c.id and cm.user_id = p_uid)))
$$;

create function public.dm_other(p_conversation_id uuid, p_uid uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select cm.user_id from public.conversation_members cm
  where cm.conversation_id = p_conversation_id and cm.user_id <> p_uid limit 1
$$;

-- Live updates: a broadcast with no content. Skipped where Realtime isn't installed (local mode, tests).
create function public.announce_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if to_regprocedure('realtime.send(jsonb, text, text, boolean)') is not null then
    begin
      execute 'select realtime.send($1, $2, $3, false)'
        using jsonb_build_object('conversation_id', new.conversation_id), 'changed', 'chat:' || new.conversation_id::text;
    exception when others then
      null; -- a failed ping must never block a message; clients also poll
    end;
  end if;
  return null;
end;
$$;
create trigger messages_announce after insert or update on public.messages
  for each row execute function public.announce_message();

-- Opening chats ----------------------------------------------------------------
create function public.league_chat(p_league_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  perform public.require_user();
  if not public.is_league_member(p_league_id) then
    raise exception 'not_a_member';
  end if;
  insert into public.conversations (league_id) values (p_league_id) on conflict (league_id) do nothing;
  select id into v_id from public.conversations where league_id = p_league_id;
  return v_id;
end;
$$;

create function public.open_dm(p_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_key text;
  v_id uuid;
begin
  if p_user_id is null or p_user_id = v_uid then
    raise exception 'invalid_member';
  end if;
  v_key := least(v_uid::text, p_user_id::text) || ':' || greatest(v_uid::text, p_user_id::text);
  select id into v_id from public.conversations where dm_key = v_key;
  if v_id is not null then
    return v_id; -- an existing chat stays readable
  end if;
  if not public.shares_league(v_uid, p_user_id) then
    raise exception 'not_friends';
  end if;
  if public.blocked_between(v_uid, p_user_id) then
    raise exception 'blocked';
  end if;
  insert into public.conversations (dm_key) values (v_key) on conflict (dm_key) do nothing;
  select id into v_id from public.conversations where dm_key = v_key;
  insert into public.conversation_members (conversation_id, user_id)
  values (v_id, v_uid), (v_id, p_user_id) on conflict do nothing;
  return v_id;
end;
$$;

-- Reading and writing ----------------------------------------------------------------
create function public.message_json(m public.messages, p_uid uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', m.id, 'sender_id', m.sender_id, 'sender_name', p.display_name,
    'body', m.body, 'created_at', m.created_at, 'deleted', m.deleted_at is not null,
    'mine', m.sender_id = p_uid,
    'hidden', exists (select 1 from public.user_blocks b where b.blocker_id = p_uid and b.blocked_id = m.sender_id))
  from public.profiles p where p.id = m.sender_id
$$;

-- Newest p_limit messages before p_before (oldest first), and whether there are more.
create function public.get_messages(p_conversation_id uuid, p_before timestamptz default null, p_limit integer default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_limit int := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_rows jsonb;
  v_more boolean;
begin
  if not public.can_read_conversation(p_conversation_id, v_uid) then
    raise exception 'invalid_conversation';
  end if;
  select coalesce(jsonb_agg(public.message_json(x, v_uid) order by x.created_at, x.id), '[]'::jsonb) into v_rows
  from (select * from public.messages m
        where m.conversation_id = p_conversation_id and (p_before is null or m.created_at < p_before)
        order by m.created_at desc, m.id desc limit v_limit) x;
  select exists (select 1 from public.messages m where m.conversation_id = p_conversation_id
                 and m.created_at < coalesce((v_rows -> 0 ->> 'created_at')::timestamptz, '-infinity'))
  into v_more;
  return jsonb_build_object('messages', v_rows, 'has_more', v_more);
end;
$$;

create function public.send_message(p_conversation_id uuid, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_body text := btrim(coalesce(p_body, ''));
  v_other uuid;
  v_row public.messages;
begin
  if not public.can_read_conversation(p_conversation_id, v_uid) then
    raise exception 'invalid_conversation';
  end if;
  if char_length(v_body) not between 1 and 1000 then
    raise exception 'invalid_message';
  end if;
  v_other := public.dm_other(p_conversation_id, v_uid);
  if v_other is not null then
    if public.blocked_between(v_uid, v_other) then
      raise exception 'blocked';
    end if;
    if not public.shares_league(v_uid, v_other) then
      raise exception 'not_friends';
    end if;
  end if;
  if (select count(*) from public.messages m where m.sender_id = v_uid and m.created_at > now() - interval '1 minute') >= 20 then
    raise exception 'slow_down';
  end if;
  insert into public.messages (conversation_id, sender_id, body) values (p_conversation_id, v_uid, v_body)
  returning * into v_row;
  update public.conversations set last_message_at = v_row.created_at where id = p_conversation_id;
  insert into public.conversation_reads (conversation_id, user_id, last_read_at) values (p_conversation_id, v_uid, v_row.created_at)
  on conflict (conversation_id, user_id) do update set last_read_at = greatest(public.conversation_reads.last_read_at, excluded.last_read_at);
  return public.message_json(v_row, v_uid);
end;
$$;

create function public.delete_message(p_message_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := public.require_user();
begin
  update public.messages set body = null, deleted_at = now()
  where id = p_message_id and sender_id = v_uid and deleted_at is null;
  if not found then
    raise exception 'invalid_message';
  end if;
end;
$$;

create function public.mark_chat_read(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := public.require_user();
begin
  if not public.can_read_conversation(p_conversation_id, v_uid) then
    raise exception 'invalid_conversation';
  end if;
  insert into public.conversation_reads (conversation_id, user_id, last_read_at) values (p_conversation_id, v_uid, now())
  on conflict (conversation_id, user_id) do update set last_read_at = now();
end;
$$;

-- Your chats: every league's group chat plus your direct messages, with the
-- last message and unread count (from others, not deleted, not blocked).
create function public.my_chats()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_uid uuid := public.require_user();
begin
  return coalesce((
    with chats as (
      select 'league'::text as kind, c.id as conversation_id, l.id as league_id, l.name as title,
             null::uuid as other_id, true as can_send, false as blocked, true as shares
      from public.league_members m join public.leagues l on l.id = m.league_id
      left join public.conversations c on c.league_id = l.id
      where m.user_id = v_uid
      union all
      select 'dm', c.id, null, p.display_name, p.id,
             public.shares_league(v_uid, p.id) and not public.blocked_between(v_uid, p.id),
             exists (select 1 from public.user_blocks b where b.blocker_id = v_uid and b.blocked_id = p.id),
             public.shares_league(v_uid, p.id)
      from public.conversation_members me
      join public.conversations c on c.id = me.conversation_id
      join public.conversation_members o on o.conversation_id = c.id and o.user_id <> v_uid
      join public.profiles p on p.id = o.user_id
      where me.user_id = v_uid
    )
    select jsonb_agg(jsonb_build_object(
      'kind', ch.kind, 'conversation_id', ch.conversation_id, 'league_id', ch.league_id, 'title', ch.title,
      'other_id', ch.other_id, 'can_send', ch.can_send, 'blocked', ch.blocked, 'shares_league', ch.shares,
      'last', (select public.message_json(m, v_uid) from public.messages m
               where m.conversation_id = ch.conversation_id order by m.created_at desc, m.id desc limit 1),
      'unread', (select count(*) from public.messages m
                 where m.conversation_id = ch.conversation_id and m.sender_id <> v_uid and m.deleted_at is null
                   and m.created_at > coalesce((select r.last_read_at from public.conversation_reads r
                                                where r.conversation_id = ch.conversation_id and r.user_id = v_uid), '-infinity')
                   and not exists (select 1 from public.user_blocks b where b.blocker_id = v_uid and b.blocked_id = m.sender_id)))
      order by (select c.last_message_at from public.conversations c where c.id = ch.conversation_id) desc nulls last, ch.title)
    from chats ch), '[]'::jsonb);
end;
$$;

-- Safety ---------------------------------------------------------------------------------
create function public.block_user(p_user_id uuid, p_block boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := public.require_user();
begin
  if p_user_id is null or p_user_id = v_uid or not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'invalid_member';
  end if;
  if coalesce(p_block, true) then
    insert into public.user_blocks (blocker_id, blocked_id) values (v_uid, p_user_id) on conflict do nothing;
  else
    delete from public.user_blocks where blocker_id = v_uid and blocked_id = p_user_id;
  end if;
  return coalesce(p_block, true);
end;
$$;

create function public.report_message(p_message_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_msg public.messages;
begin
  select * into v_msg from public.messages where id = p_message_id;
  if not found or not public.can_read_conversation(v_msg.conversation_id, v_uid) or v_msg.sender_id = v_uid then
    raise exception 'invalid_message';
  end if;
  insert into public.message_reports (message_id, reporter_id, reason)
  values (p_message_id, v_uid, nullif(left(btrim(coalesce(p_reason, '')), 300), ''))
  on conflict do nothing;
end;
$$;

-- Push for new messages ------------------------------------------------------------------
create function public.set_message_push(p_endpoint text, p_p256dh text, p_auth text, p_time_zone text, p_on boolean)
returns boolean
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
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth, time_zone, messages)
  values (p_endpoint, v_uid, p_p256dh, p_auth, p_time_zone, coalesce(p_on, false))
  on conflict (endpoint) do update set
    user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, time_zone = excluded.time_zone,
    messages = excluded.messages, updated_at = now(),
    remind_at = case when public.push_subscriptions.user_id = excluded.user_id then public.push_subscriptions.remind_at end,
    last_call = case when public.push_subscriptions.user_id = excluded.user_id then public.push_subscriptions.last_call else false end;
  delete from public.push_subscriptions s
  where s.endpoint = p_endpoint and not s.messages and s.remind_at is null and not s.last_call;
  return coalesce(p_on, false);
end;
$$;

-- Reminder settings now keep a device that still wants message pushes.
create or replace function public.save_reminders(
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
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth, time_zone, remind_at, last_call)
  values (p_endpoint, v_uid, p_p256dh, p_auth, p_time_zone, p_remind_at, coalesce(p_last_call, false))
  on conflict (endpoint) do update set
    user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, time_zone = excluded.time_zone,
    remind_at = excluded.remind_at, last_call = excluded.last_call, updated_at = now(),
    messages = case when public.push_subscriptions.user_id = excluded.user_id then public.push_subscriptions.messages else false end,
    last_reminded_on = case when public.push_subscriptions.user_id = excluded.user_id then public.push_subscriptions.last_reminded_on end;
  delete from public.push_subscriptions s
  where s.endpoint = p_endpoint and not s.messages and s.remind_at is null and not s.last_call;
  return jsonb_build_object('remind_at', to_char(p_remind_at, 'HH24:MI'), 'last_call', coalesce(p_last_call, false));
end;
$$;

create or replace function public.my_reminders(p_endpoint text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('remind_at', to_char(s.remind_at, 'HH24:MI'), 'last_call', s.last_call, 'messages', s.messages)
  from public.push_subscriptions s
  where s.endpoint = p_endpoint and s.user_id = public.require_user()
$$;

-- Devices to tell about a new message: everyone else who can read the chat,
-- wants message pushes and hasn't blocked the sender. Service role only.
create function public.message_push_targets(p_message_id uuid)
returns table (endpoint text, p256dh text, auth text, title text, body text, conversation_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select s.endpoint, s.p256dh, s.auth,
         case when c.league_id is not null then l.name else p.display_name end,
         case when c.league_id is not null then p.display_name || ': ' || left(m.body, 140) else left(m.body, 160) end,
         c.id
  from public.messages m
  join public.conversations c on c.id = m.conversation_id
  left join public.leagues l on l.id = c.league_id
  join public.profiles p on p.id = m.sender_id
  join public.push_subscriptions s on s.messages and s.user_id <> m.sender_id
  where m.id = p_message_id and m.deleted_at is null
    and public.can_read_conversation(c.id, s.user_id)
    and not exists (select 1 from public.user_blocks b where b.blocker_id = s.user_id and b.blocked_id = m.sender_id)
$$;

-- For notification taps: a league of yours that opens this chat (its own
-- league for a group chat, otherwise any league you share with the other person).
create function public.chat_landing(p_conversation_id uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_league uuid;
begin
  if not public.can_read_conversation(p_conversation_id, v_uid) then
    raise exception 'invalid_conversation';
  end if;
  select c.league_id into v_league from public.conversations c where c.id = p_conversation_id;
  if v_league is null then
    select a.league_id into v_league from public.league_members a
    join public.league_members b on b.league_id = a.league_id and b.user_id = public.dm_other(p_conversation_id, v_uid)
    where a.user_id = v_uid order by a.joined_at limit 1;
  end if;
  if v_league is null then
    select m.league_id into v_league from public.league_members m where m.user_id = v_uid order by m.joined_at limit 1;
  end if;
  return v_league;
end;
$$;

-- Grants -----------------------------------------------------------------------------------
revoke all on function
  public.shares_league(uuid, uuid), public.blocked_between(uuid, uuid), public.can_read_conversation(uuid, uuid),
  public.dm_other(uuid, uuid), public.announce_message(), public.message_json(public.messages, uuid),
  public.league_chat(uuid), public.open_dm(uuid), public.get_messages(uuid, timestamptz, integer),
  public.send_message(uuid, text), public.delete_message(uuid), public.mark_chat_read(uuid), public.my_chats(),
  public.block_user(uuid, boolean), public.report_message(uuid, text),
  public.set_message_push(text, text, text, text, boolean), public.message_push_targets(uuid), public.chat_landing(uuid)
  from public, anon, authenticated;
grant execute on function
  public.league_chat(uuid), public.open_dm(uuid), public.get_messages(uuid, timestamptz, integer),
  public.send_message(uuid, text), public.delete_message(uuid), public.mark_chat_read(uuid), public.my_chats(),
  public.block_user(uuid, boolean), public.report_message(uuid, text),
  public.set_message_push(text, text, text, text, boolean), public.chat_landing(uuid)
  to authenticated;
grant execute on function public.message_push_targets(uuid) to service_role;
