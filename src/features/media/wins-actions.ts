"use server";

import { createClient } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/result";
import { signProofUrls, UUID } from "@/lib/proofs";
import type { FeedItem } from "@/features/review/types";

export type WinsPage = { items: FeedItem[]; has_more: boolean; urls: Record<string, string> };

/**
 * Contract: league_wins(p_league_id, p_user_id, p_before, p_before_id, p_limit) -> { items, has_more }.
 * Comes with addresses for the thumbnails only. Photos from before thumbnails
 * existed have to use the photo itself; full photos and videos are signed when opened.
 */
export async function getWins(leagueId: string, member: string, before: string, beforeId: string): Promise<ActionResult<WinsPage>> {
  const client = await createClient();
  const { data, error } = await client.rpc("league_wins", {
    p_league_id: leagueId, p_user_id: UUID.test(member) ? member : null,
    p_before: before || null, p_before_id: UUID.test(beforeId) ? beforeId : null, p_limit: 24,
  });
  if (error) return { ok: false, error: friendlyError(error.message) };
  const page = data as Omit<WinsPage, "urls">;
  const urls = await signProofUrls(client, page.items.map((i) => { const p = i.proofs[0]; return p && (p.thumb ?? (p.kind === "video" ? null : p.path)); }));
  return { ok: true, data: { ...page, urls } };
}

/** Addresses for up to six files at once. Storage only signs what the caller may see. */
export async function getMedia(paths: string): Promise<ActionResult<Record<string, string>>> {
  const wanted = paths.split(",").filter((p) => /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[\w-]{1,64}\.(jpg|mp4)$/.test(p)).slice(0, 6);
  return { ok: true, data: await signProofUrls(await createClient(), wanted) };
}
