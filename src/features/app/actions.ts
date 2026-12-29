"use server";

import { createClient } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/result";
import { revalidatePath } from "next/cache";
import { removeProofs } from "@/lib/proofs";
import type { Reactions } from "@/features/review/types";
import type { Friend, MyStats } from "./types";

/** Contract: my_stats(p_league_id) -> MyStats. */
export async function getMyStats(leagueId: string): Promise<ActionResult<MyStats>> {
  const client = await createClient();
  const { data, error } = await client.rpc("my_stats", { p_league_id: leagueId });
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: data as MyStats };
}

/** Contract: my_friends() -> Friend[]. */
export async function getMyFriends(): Promise<ActionResult<Friend[]>> {
  const client = await createClient();
  const { data, error } = await client.rpc("my_friends", {});
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: (data ?? []) as Friend[] };
}

/** Contract: member_stats(p_league_id, p_user_id) -> MyStats & { display_name }. Raises stats_private. */
export async function getMemberStats(leagueId: string, userId: string): Promise<ActionResult<MyStats>> {
  const client = await createClient();
  const { data, error } = await client.rpc("member_stats", { p_league_id: leagueId, p_user_id: userId });
  if (error) return { ok: false, error: error.message.includes("stats_private") ? "stats_private" : friendlyError(error.message) };
  return { ok: true, data: data as MyStats };
}

/** Contract: set_habit_pillar(p_habit_id, p_pillar | null). */
export async function setHabitPillar(habitId: string, pillar: string | null): Promise<ActionResult> {
  const client = await createClient();
  const { error } = await client.rpc("set_habit_pillar", { p_habit_id: habitId, p_pillar: pillar });
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: undefined };
}

/** Contract: set_hexagon_public(p_public) -> boolean. */
export async function setHexagonPublic(value: boolean): Promise<ActionResult<boolean>> {
  const client = await createClient();
  const { data, error } = await client.rpc("set_hexagon_public", { p_public: value });
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: data as boolean };
}

/** Contract: react_to_proof(p_checkin_id, p_vote: 1 | -1 | 0) -> Reactions. */
export async function reactToProof(checkinId: string, vote: 1 | -1 | 0): Promise<ActionResult<Reactions>> {
  const client = await createClient();
  const { data, error } = await client.rpc("react_to_proof", { p_checkin_id: checkinId, p_vote: vote });
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: data as Reactions };
}

/** Contract: transfer_league(p_league_id, p_new_owner). */
export async function transferLeague(leagueId: string, newOwner: string): Promise<ActionResult> {
  const client = await createClient();
  const { error } = await client.rpc("transfer_league", { p_league_id: leagueId, p_new_owner: newOwner });
  if (error) return { ok: false, error: friendlyError(error.message) };
  revalidatePath(`/league/${leagueId}`);
  return { ok: true, data: undefined };
}

/**
 * Contract: delete_league(p_league_id, p_confirm) -> { removed_paths }.
 * Then removes the photo files and the temporary delete grants.
 */
export async function deleteLeague(leagueId: string, confirm: string): Promise<ActionResult> {
  const client = await createClient();
  const { data, error } = await client.rpc("delete_league", { p_league_id: leagueId, p_confirm: confirm });
  if (error) return { ok: false, error: friendlyError(error.message) };
  const paths = (data as { removed_paths: string[] }).removed_paths ?? [];
  if (paths.length) {
    await removeProofs(client, paths);
    await client.rpc("forget_deleted_paths", { p_paths: paths });
  }
  revalidatePath("/");
  return { ok: true, data: undefined };
}
