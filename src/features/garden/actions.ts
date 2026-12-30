"use server";

import { createClient } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/result";
import type { CareAction, CareResult, Garden } from "./types";

/** Contract: garden_state(p_league_id) -> Garden. Reads only; used by the preview on Tasks. */
export async function getGarden(leagueId: string): Promise<ActionResult<Garden>> {
  const client = await createClient();
  const { data, error } = await client.rpc("garden_state", { p_league_id: leagueId });
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: data as Garden };
}

/** Contract: visit_garden(p_league_id) -> Garden with stats. Catches up on time and notices growth. */
export async function visitGarden(leagueId: string): Promise<ActionResult<Garden>> {
  const client = await createClient();
  const { data, error } = await client.rpc("visit_garden", { p_league_id: leagueId });
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: data as Garden };
}

/** Contract: care_for_pet(...) -> CareResult. The same actionId is applied at most once. */
export async function careForPet(leagueId: string, pet: string, action: CareAction, actionId: string): Promise<ActionResult<CareResult>> {
  const client = await createClient();
  const { data, error } = await client.rpc("care_for_pet", { p_league_id: leagueId, p_pet: pet, p_action: action, p_action_id: actionId });
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: data as CareResult };
}

export async function finishGardenIntro(): Promise<ActionResult> {
  const client = await createClient();
  const { error } = await client.rpc("finish_garden_intro", {});
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: undefined };
}
