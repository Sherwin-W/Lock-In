"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/result";
import { removeProofs, uploadProof, UUID } from "@/lib/proofs";

/** Contract: challenge_checkin(p_checkin_id) -> challenge uuid. Counts as a "not legit" vote. */
export async function challengeCheckin(leagueId: string, checkinId: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("challenge_checkin", { p_checkin_id: checkinId });
  if (error) return { ok: false, error: friendlyError(error.message) };
  revalidatePath("/");
  revalidatePath(`/league/${leagueId}`);
  return { ok: true, data: undefined };
}

/** Contract: cast_vote(p_challenge_id, p_legit). Blind; can change while the round is open. */
export async function castVote(leagueId: string, challengeId: string, legit: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("cast_vote", { p_challenge_id: challengeId, p_legit: legit });
  if (error) return { ok: false, error: friendlyError(error.message) };
  revalidatePath("/");
  revalidatePath(`/league/${leagueId}`);
  return { ok: true, data: undefined };
}

/**
 * Contract: appeal_checkin(p_checkin_id, p_photo_path, p_photo_hash, p_taken_local,
 * p_taken_offset_min, p_note). One appeal, within 24h of rejection, same-day photo.
 */
export async function appealCheckin(form: FormData): Promise<ActionResult> {
  const leagueId = String(form.get("league_id") ?? "");
  const checkinId = String(form.get("checkin_id") ?? "");
  if (!UUID.test(checkinId)) return { ok: false, error: friendlyError("invalid_checkin") };

  const supabase = await createClient();
  const up = await uploadProof(supabase, leagueId, form);
  if (!up.ok) return { ok: false, error: friendlyError(up.error) };

  const { error } = await supabase.rpc("appeal_checkin", {
    p_checkin_id: checkinId,
    p_photo_path: up.proof.path,
    p_photo_hash: up.proof.hash,
    p_taken_local: up.proof.takenLocal,
    p_taken_offset_min: up.proof.offsetMin,
    p_note: String(form.get("note") ?? ""),
  });
  if (error) {
    await removeProofs(supabase, [up.proof.path]);
    return { ok: false, error: friendlyError(error.message) };
  }
  revalidatePath("/");
  revalidatePath(`/league/${leagueId}`);
  return { ok: true, data: undefined };
}
