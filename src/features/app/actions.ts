"use server";

import { createClient } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/result";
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
