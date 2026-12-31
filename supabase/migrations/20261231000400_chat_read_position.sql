-- Read up to the message someone actually saw, not "everything until now".
-- Additive: mark_chat_read() stays for apps that are still open on the old version.
--
-- Unread counts already leave out your own messages and are kept per person and
-- per conversation, so this position is all that decides them, on every device.

create function public.mark_chat_read_to(p_conversation_id uuid, p_message_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_at timestamptz;
begin
  if not public.can_read_conversation(p_conversation_id, v_uid) then
    raise exception 'invalid_conversation';
  end if;
  select m.created_at into v_at from public.messages m
  where m.id = p_message_id and m.conversation_id = p_conversation_id;
  if not found then
    raise exception 'invalid_message';
  end if;
  insert into public.conversation_reads (conversation_id, user_id, last_read_at) values (p_conversation_id, v_uid, v_at)
  on conflict (conversation_id, user_id)
    do update set last_read_at = greatest(public.conversation_reads.last_read_at, excluded.last_read_at); -- never backwards
end;
$$;

revoke all on function public.mark_chat_read_to(uuid, uuid) from public, anon, authenticated;
grant execute on function public.mark_chat_read_to(uuid, uuid) to authenticated;
