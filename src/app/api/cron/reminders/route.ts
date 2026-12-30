import { createClient } from "@supabase/supabase-js";
import webpush from "web-push";
import { isLocalMode } from "@/lib/local/mode";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MESSAGES = {
  daily: { title: "Time to lock in", body: "You haven't checked in today. One photo keeps your streak going.", tag: "daily" },
  last_call: { title: "Last call", body: "Yesterday closes at 2 am. There's still time to add a photo.", tag: "last-call" },
} as const;

/**
 * Sends the reminders that are due. Call every ~15 minutes with
 * `Authorization: Bearer $CRON_SECRET` (Vercel Cron and the GitHub workflow both do).
 */
async function run(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  if (isLocalMode()) return Response.json({ error: "Reminders need real Supabase." }, { status: 501 });
  const env = {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL, service: process.env.SUPABASE_SERVICE_ROLE_KEY,
    publicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY,
    subject: process.env.VAPID_SUBJECT ?? "mailto:hello@example.com",
  };
  const missing = Object.entries(env).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) return Response.json({ error: "Reminders aren't configured.", missing }, { status: 503 });

  const db = createClient(env.url!, env.service!, { auth: { persistSession: false, autoRefreshToken: false } });
  webpush.setVapidDetails(env.subject, env.publicKey!, env.privateKey!);
  const { data, error } = await db.rpc("claim_due_reminders", { p_now: new Date().toISOString() });
  if (error) return Response.json({ error: error.message }, { status: 500 });

  const due = (data ?? []) as { endpoint: string; p256dh: string; auth: string; kind: keyof typeof MESSAGES }[];
  let sent = 0, gone = 0, failed = 0;
  await Promise.all(due.map(async (d) => {
    const message = MESSAGES[d.kind] ?? MESSAGES.daily;
    try {
      await webpush.sendNotification({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } },
        JSON.stringify({ ...message, url: "/" }), { TTL: 60 * 60, urgency: "normal" });
      sent += 1;
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) { gone += 1; await db.rpc("forget_push_endpoint", { p_endpoint: d.endpoint }); }
      else failed += 1;
    }
  }));
  return Response.json({ due: due.length, sent, gone, failed });
}

export const GET = run;
export const POST = run;
