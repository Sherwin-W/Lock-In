"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/result";
import { removeProofs, uploadProof, UUID } from "@/lib/proofs";
import type { TodayState } from "./types";

/**
 * Contract: submit_checkin(p_league_id, p_habit_id, p_photo_path, p_photo_hash,
 * p_taken_local, p_taken_offset_min) -> TodayState.
 * The photo is uploaded first; the database decides which day it counts for.
 */
export async function submitCheckin(form: FormData): Promise<ActionResult<TodayState>> {
  const leagueId = String(form.get("league_id") ?? "");
  const habitId = String(form.get("habit_id") ?? "");
  if (!UUID.test(habitId)) return { ok: false, error: friendlyError("invalid_habit") };

  const supabase = await createClient();
  const up = await uploadProof(supabase, leagueId, form);
  if (!up.ok) return { ok: false, error: friendlyError(up.error) };

  const { data, error } = await supabase.rpc("submit_checkin", {
    p_league_id: leagueId,
    p_habit_id: habitId,
    p_photo_path: up.proof.path,
    p_photo_hash: up.proof.hash,
    p_taken_local: up.proof.takenLocal,
    p_taken_offset_min: up.proof.offsetMin,
  });
  if (error) {
    await removeProofs(supabase, [up.proof.path]);
    return { ok: false, error: friendlyError(error.message) };
  }
  revalidatePath(`/league/${leagueId}`);
  return { ok: true, data: data as TodayState };
}

/**
 * Contract: undo_checkin(p_league_id, p_habit_id, p_date) -> TodayState & { removed_paths }.
 * Only while the day is open and nobody has challenged it.
 */
export async function undoCheckin(
  leagueId: string,
  habitId: string,
  date: string,
): Promise<ActionResult<TodayState>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("undo_checkin", {
    p_league_id: leagueId,
    p_habit_id: habitId,
    p_date: date,
  });
  if (error) return { ok: false, error: friendlyError(error.message) };
  const { removed_paths, ...today } = data as TodayState & { removed_paths: string[] };
  await removeProofs(supabase, removed_paths);
  revalidatePath(`/league/${leagueId}`);
  return { ok: true, data: today };
}
