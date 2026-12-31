import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import webpush from "web-push";
import { isLocalMode } from "@/lib/local/mode";

export type PushPayload = { title: string; body: string; url: string; tag: string };
type Target = { endpoint: string; p256dh: string; auth: string };

/** Server-side push setup, or the names of the settings that are missing. */
export function pushSetup() {
  const env = {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL, service: process.env.SUPABASE_SERVICE_ROLE_KEY,
    publicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY,
    subject: process.env.VAPID_SUBJECT ?? "mailto:hello@example.com",
  };
  const missing = Object.entries(env).filter(([, v]) => !v).map(([k]) => k);
  if (isLocalMode() || missing.length) return { ok: false as const, missing };
  webpush.setVapidDetails(env.subject, env.publicKey!, env.privateKey!);
  const db = createClient(env.url!, env.service!, { auth: { persistSession: false, autoRefreshToken: false } });
  return { ok: true as const, db };
}

/** Sends one payload per target; forgets endpoints the push service says are gone. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped project schema
export async function sendPushes(db: SupabaseClient<any, "public", "public", any, any>, items: { target: Target; payload: PushPayload }[]) {
  let sent = 0, gone = 0, failed = 0;
  await Promise.all(items.map(async ({ target, payload }) => {
    try {
      await webpush.sendNotification({ endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
        JSON.stringify(payload), { TTL: 60 * 60, urgency: "normal" });
      sent += 1;
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) { gone += 1; await db.rpc("forget_push_endpoint", { p_endpoint: target.endpoint }); }
      else failed += 1;
    }
  }));
  return { sent, gone, failed };
}
