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
    const rt = localDemo ? null : client();
    const channel = rt?.channel(`chat:${conversationId}`).on("broadcast", { event: "changed" }, () => latest.current()).subscribe();
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", fire);
      if (channel) void rt?.removeChannel(channel);
    };
  }, [conversationId, localDemo]);
}
