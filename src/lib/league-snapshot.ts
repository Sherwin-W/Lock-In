import { loadAvatars } from "@/lib/avatars";
import { signProofUrls } from "@/lib/proofs";
import type { createClient } from "@/lib/supabase/server";
import type { AvatarMap } from "@/features/avatar/store";
import type { TodayState } from "@/features/checkin/types";
import type { WeekState } from "@/features/progression/types";
import type { FeedItem } from "@/features/review/types";

export type LeagueSnapshot = {
  today: TodayState; week: WeekState; feed: FeedItem[];
  /** Thumbnail addresses by path, for your own open days. */
  urls: Record<string, string>;
  /** Pictures of everyone the caller can see; null if they could not be loaded. */
  avatars: AvatarMap | null;
};
export async function withProofUrls(client: Awaited<ReturnType<typeof createClient>>, data: unknown): Promise<LeagueSnapshot> {
  const snapshot = data as LeagueSnapshot;
  const [urls, avatars] = await Promise.all([
    // Only what the Tasks tab shows: your own thumbnails for the days still open. The gallery asks for its own.
    signProofUrls(client, snapshot.feed.filter((i) => i.is_me && i.checkin_date >= (snapshot.today.grace?.date ?? snapshot.today.date))
      .map((i) => { const p = i.proofs[0]; return p && (p.thumb ?? (p.kind === "video" ? null : p.path)); })),
    loadAvatars(client),
  ]);
  return { ...snapshot, urls, avatars };
}
