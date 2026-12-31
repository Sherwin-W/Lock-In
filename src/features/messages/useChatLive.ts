"use client";

import { useEffect, useRef } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let realtime: SupabaseClient | null = null;
/** A Realtime-only client. It never signs in: chat pings carry no content. */
function client() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  realtime ??= createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  return realtime;
}

type Shared = { listeners: Set<() => void>; leave: () => void };
const joined = new Map<string, Shared>();

/** One Realtime channel per conversation, however many parts of the app listen to it. */
function listen(conversationId: string, fn: () => void): () => void {
  const rt = client();
  if (!rt) return () => {};
  let shared = joined.get(conversationId);
  if (!shared) {
    const listeners = new Set<() => void>();
    const tell = () => listeners.forEach((l) => l());
    let before = false;
    const channel = rt.channel(`chat:${conversationId}`).on("broadcast", { event: "changed" }, tell)
      // Back after a lost connection: pings sent meanwhile are gone, so look again.
      .subscribe((status) => { if (status === "SUBSCRIBED") { if (before) tell(); before = true; } });
    shared = { listeners, leave: () => { void rt.removeChannel(channel); } };
    joined.set(conversationId, shared);
  }
  shared.listeners.add(fn);
  const mine = shared;
  return () => { mine.listeners.delete(fn); if (!mine.listeners.size) { joined.delete(conversationId); mine.leave(); } };
}

/** Calls onChange when any of these conversations changes. For unread counts, which also refresh on a timer. */
export function useChatPings(conversationIds: string[], onChange: () => void, localDemo: boolean) {
  const latest = useRef(onChange);
  useEffect(() => { latest.current = onChange; }, [onChange]);
  const key = [...conversationIds].sort().join();
  useEffect(() => {
    if (localDemo || !key) return;
    const off = key.split(",").map((id) => listen(id, () => latest.current()));
    return () => off.forEach((f) => f());
  }, [key, localDemo]);
}

/**
 * Calls onChange when something happens in a conversation: right away through
 * a Realtime ping, and on a timer as a safety net (every 4s in local mode,
 * where there is no Realtime; every 30s otherwise). Also on focus.
 */
export function useChatLive(conversationId: string | null, onChange: () => void, localDemo: boolean) {
  const latest = useRef(onChange);
  useEffect(() => { latest.current = onChange; }, [onChange]);
  useEffect(() => {
    if (!conversationId) return;
    const fire = () => { if (document.visibilityState === "visible") latest.current(); };
    const timer = setInterval(fire, localDemo ? 4_000 : 30_000);
    window.addEventListener("focus", fire);
    const off = localDemo ? null : listen(conversationId, () => latest.current());
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", fire);
      off?.();
    };
  }, [conversationId, localDemo]);
}
