import { pushSetup, sendPushes } from "@/lib/push";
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
  const setup = pushSetup();
  if (!setup.ok) return Response.json({ error: "Reminders aren't configured.", missing: setup.missing }, { status: 503 });

  const { data, error } = await setup.db.rpc("claim_due_reminders", { p_now: new Date().toISOString() });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  const due = (data ?? []) as { endpoint: string; p256dh: string; auth: string; kind: keyof typeof MESSAGES }[];
  const result = await sendPushes(setup.db, due.map((d) => ({ target: d, payload: { ...(MESSAGES[d.kind] ?? MESSAGES.daily), url: "/" } })));
  return Response.json({ due: due.length, ...result });
}

export const GET = run;
export const POST = run;
