"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/result";
import type { TodayState } from "@/features/checkin/types";
import type { WeekState } from "./types";

export type LeagueSnapshot = { today: TodayState; week: WeekState };

export async function getLeagueSnapshot(leagueId: string): Promise<ActionResult<LeagueSnapshot>> {
  const client = await createClient();
  const { data, error } = await client.rpc("league_snapshot", { p_league_id: leagueId });
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: data as LeagueSnapshot };
}
export async function checkInWithSnapshot(leagueId: string, habitId: string, completed: boolean): Promise<ActionResult<LeagueSnapshot>> {
  const client = await createClient();
  const { data, error } = await client.rpc("set_checkin_snapshot", { p_league_id: leagueId, p_habit_id: habitId, p_completed: completed });
  if (error) return { ok: false, error: friendlyError(error.message) };
  revalidatePath("/");
  return { ok: true, data: data as LeagueSnapshot };
}
