"use server";

import { createClient } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/result";
import { withProofUrls, type LeagueSnapshot } from "@/lib/league-snapshot";
export type { LeagueSnapshot } from "@/lib/league-snapshot";

export async function getLeagueSnapshot(leagueId: string): Promise<ActionResult<LeagueSnapshot>> {
  const client = await createClient();
  const { data, error } = await client.rpc("league_snapshot", { p_league_id: leagueId });
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: await withProofUrls(client, data) };
}
