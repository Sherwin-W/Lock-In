"use server";

import { createClient } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/result";
import type { SocialState } from "./types";

function result(response: { data: unknown; error: { message: string } | null }): ActionResult<SocialState> {
  if (response.error) return { ok: false, error: friendlyError(response.error.message) };
  return { ok: true, data: response.data as SocialState };
}
export async function sendCheer(leagueId: string, recipientId: string) {
  const client = await createClient();
  return result(await client.rpc("send_cheer", { p_league_id: leagueId, p_recipient_id: recipientId }));
}
export async function makePlan(leagueId: string, habitId: string, localTime: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(localTime)) return { ok: false as const, error: "Choose a date and time for your plan." };
  const client = await createClient();
  return result(await client.rpc("make_plan", { p_league_id: leagueId, p_habit_id: habitId, p_local_time: localTime }));
}
export async function respondToPlan(planId: string, join: boolean) {
  const client = await createClient();
  return result(await client.rpc("respond_to_plan", { p_plan_id: planId, p_join: join }));
}
export async function cancelPlan(planId: string) {
  const client = await createClient();
  return result(await client.rpc("cancel_plan", { p_plan_id: planId }));
}
