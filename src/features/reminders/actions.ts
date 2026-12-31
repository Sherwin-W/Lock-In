"use server";

import { createClient } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/result";

export type ReminderSettings = { remind_at: string | null; last_call: boolean; messages?: boolean };
type Sub = { endpoint: string; p256dh: string; auth: string };

/** Contract: save_reminders(endpoint, p256dh, auth, time_zone, remind_at, last_call). */
export async function saveReminders(sub: Sub, timeZone: string, settings: ReminderSettings): Promise<ActionResult<ReminderSettings>> {
  const client = await createClient();
  const { data, error } = await client.rpc("save_reminders", {
    p_endpoint: sub.endpoint, p_p256dh: sub.p256dh, p_auth: sub.auth, p_time_zone: timeZone,
    p_remind_at: settings.remind_at, p_last_call: settings.last_call,
  });
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: data as ReminderSettings };
}

/** Contract: my_reminders(endpoint) -> settings for this device, or null. */
export async function getReminders(endpoint: string): Promise<ActionResult<ReminderSettings | null>> {
  const client = await createClient();
  const { data, error } = await client.rpc("my_reminders", { p_endpoint: endpoint });
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: (data ?? null) as ReminderSettings | null };
}
