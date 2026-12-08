"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/result";
import type { TodayState } from "./types";

/**
 * Contract: set_checkin(p_league_id, p_habit_id, p_completed) -> TodayState.
 * Sets the target state for today (league time zone); safe to retry.
 */
export async function setCheckin(
  leagueId: string,
  habitId: string,
  completed: boolean,
): Promise<ActionResult<TodayState>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("set_checkin", {
    p_league_id: leagueId,
    p_habit_id: habitId,
    p_completed: completed,
  });
  if (error) return { ok: false, error: friendlyError(error.message) };
  revalidatePath(`/league/${leagueId}`);
  return { ok: true, data: data as TodayState };
}

export async function getToday(leagueId: string): Promise<TodayState | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("league_today", { p_league_id: leagueId });
  return error ? null : (data as TodayState);
}
