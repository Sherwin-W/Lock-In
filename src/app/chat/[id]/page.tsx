import { notFound, redirect } from "next/navigation";
import type { ChatSummary } from "@/features/messages/types";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Where a message notification lands: the right league, with the chat open. */
export default async function ChatLink({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const client = await createClient();
  const { data: auth } = await client.auth.getUser();
  if (!auth.user) redirect(`/login?next=${encodeURIComponent(`/chat/${id}`)}`);
  const { data: league, error } = await client.rpc("chat_landing", { p_conversation_id: id });
  if (error || !league) notFound();
  // Group chats open over League, direct messages over Friends.
  const { data: chats } = await client.rpc("my_chats", {});
  const group = ((chats ?? []) as ChatSummary[]).some((c) => c.kind === "league" && c.conversation_id === id);
  redirect(`/league/${league}?tab=${group ? "league" : "friends"}&chat=${id}`);
}
