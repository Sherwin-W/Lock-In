"use server";

import { after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { pushSetup, sendPushes } from "@/lib/push";
import { friendlyError, type ActionResult } from "@/lib/result";
import type { ChatSummary, ChatTarget, Message, MessagePage } from "./types";

/** Resolves a league chat or DM to its conversation id (creating it if needed). */
export async function openChat(target: ChatTarget): Promise<ActionResult<string>> {
  if (target.kind === "conversation") return { ok: true, data: target.id };
  const client = await createClient();
  const { data, error } = target.kind === "league"
    ? await client.rpc("league_chat", { p_league_id: target.leagueId })
    : await client.rpc("open_dm", { p_user_id: target.userId });
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: data as string };
}

/** Contract: get_messages(conversation, before?, limit?) -> { messages (oldest first), has_more }. */
export async function fetchMessages(conversationId: string, before?: string): Promise<ActionResult<MessagePage>> {
  const client = await createClient();
  const { data, error } = await client.rpc("get_messages", { p_conversation_id: conversationId, p_before: before ?? null, p_limit: 50 });
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: data as MessagePage };
}

/** Contract: send_message(conversation, body) -> Message. Then pushes to other readers who want them. */
export async function sendMessage(conversationId: string, body: string): Promise<ActionResult<Message>> {
  const client = await createClient();
  const { data, error } = await client.rpc("send_message", { p_conversation_id: conversationId, p_body: body });
  if (error) return { ok: false, error: friendlyError(error.message) };
  const message = data as Message;
  after(async () => {
    const setup = pushSetup();
    if (!setup.ok) return;
    const { data: targets } = await setup.db.rpc("message_push_targets", { p_message_id: message.id });
    const rows = (targets ?? []) as { endpoint: string; p256dh: string; auth: string; title: string; body: string; conversation_id: string }[];
    await sendPushes(setup.db, rows.map((t) => ({
      target: t, payload: { title: t.title, body: t.body, url: `/chat/${t.conversation_id}`, tag: `chat-${t.conversation_id}` },
    })));
  });
  return { ok: true, data: message };
}

export async function deleteMessage(messageId: string): Promise<ActionResult> {
  const client = await createClient();
  const { error } = await client.rpc("delete_message", { p_message_id: messageId });
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: undefined };
}

/** Contract: mark_chat_read_to(conversation, message). Newer messages stay unread. */
export async function markChatRead(conversationId: string, messageId: string): Promise<ActionResult> {
  const client = await createClient();
  const { error } = await client.rpc("mark_chat_read_to", { p_conversation_id: conversationId, p_message_id: messageId });
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: undefined };
}

/** Contract: my_chats() -> ChatSummary[]. */
export async function getChats(): Promise<ActionResult<ChatSummary[]>> {
  const client = await createClient();
  const { data, error } = await client.rpc("my_chats", {});
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: (data ?? []) as ChatSummary[] };
}

export async function blockUser(userId: string, block: boolean): Promise<ActionResult> {
  const client = await createClient();
  const { error } = await client.rpc("block_user", { p_user_id: userId, p_block: block });
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: undefined };
}

export async function reportMessage(messageId: string, reason: string): Promise<ActionResult> {
  const client = await createClient();
  const { error } = await client.rpc("report_message", { p_message_id: messageId, p_reason: reason });
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: undefined };
}

/** Contract: set_message_push(endpoint, p256dh, auth, time_zone, on) -> boolean. */
export async function setMessagePush(sub: { endpoint: string; p256dh: string; auth: string }, timeZone: string, on: boolean): Promise<ActionResult<boolean>> {
  const client = await createClient();
  const { data, error } = await client.rpc("set_message_push", {
    p_endpoint: sub.endpoint, p_p256dh: sub.p256dh, p_auth: sub.auth, p_time_zone: timeZone, p_on: on,
  });
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: !!data };
}
