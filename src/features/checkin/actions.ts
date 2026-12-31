"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/result";
import { dropUpload, openUpload, readClaims, readUpload, removeProofs, UUID, type UploadSlot } from "@/lib/proofs";
import { withProofUrls, type LeagueSnapshot } from "@/lib/league-snapshot";

/** Step 1 of a check-in: where to send the files. They go straight to storage, not through this server. */
export async function startCheckin(leagueId: string, kind: "photo" | "video"): Promise<ActionResult<{ file: UploadSlot; thumb: UploadSlot }>> {
  const slots = await openUpload(await createClient(), leagueId, kind === "video" ? "video" : "photo");
  return slots.ok ? { ok: true, data: { file: slots.file, thumb: slots.thumb } } : { ok: false, error: friendlyError(slots.error) };
}

/**
 * Step 2, once both files arrived. Reads what the files really are, then
 * Contract: submit_media_checkin_snapshot(p_league_id, p_habit_id, p_media, p_taken_local, p_taken_offset_min) -> LeagueSnapshot.
 * The database decides which day it counts for. Files of a refused check-in are removed.
 */
export async function finishCheckin(leagueId: string, habitId: string, path: string,
  claims: { hash: string; takenLocal: string | null; offsetMin: number | null }): Promise<ActionResult<LeagueSnapshot>> {
  if (!UUID.test(habitId)) return { ok: false, error: friendlyError("invalid_habit") };
  const supabase = await createClient();
  const refuse = async (code: string) => { await dropUpload(supabase, path); return { ok: false as const, error: friendlyError(code) }; };
  const said = readClaims(claims);
  if (!said) return refuse("invalid_photo");
  const upload = await readUpload(supabase, leagueId, path);
  if (!upload.ok) return refuse(upload.error);

  const { data, error } = await supabase.rpc("submit_media_checkin_snapshot", {
    p_league_id: leagueId, p_habit_id: habitId,
    p_media: { path: upload.path, thumb: upload.thumb, hash: said.hash, ...upload.media },
    p_taken_local: said.takenLocal, p_taken_offset_min: said.offsetMin,
  });
  if (error) return refuse(error.message);
  revalidatePath("/");
  revalidatePath(`/league/${leagueId}`);
  return { ok: true, data: await withProofUrls(supabase, data) };
}

/** The check-in was cancelled, or its upload failed: remove whatever arrived. */
export async function abandonCheckin(path: string): Promise<void> {
  await dropUpload(await createClient(), path);
}

/**
 * Contract: undo_checkin_snapshot(p_league_id, p_habit_id, p_date) -> LeagueSnapshot & { removed_paths }.
 * Only while the day is open and nobody has challenged it.
 */
export async function undoCheckin(
  leagueId: string,
  habitId: string,
  date: string,
): Promise<ActionResult<LeagueSnapshot>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("undo_checkin_snapshot", {
    p_league_id: leagueId,
    p_habit_id: habitId,
    p_date: date,
  });
  if (error) return { ok: false, error: friendlyError(error.message) };
  const { removed_paths, ...today } = data as LeagueSnapshot & { removed_paths: string[] };
  await removeProofs(supabase, removed_paths);
  revalidatePath("/");
  revalidatePath(`/league/${leagueId}`);
  return { ok: true, data: await withProofUrls(supabase, today) };
}
