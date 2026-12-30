import { loadAvatars } from "@/lib/avatars";
import { signProofUrls } from "@/lib/proofs";
import type { createClient } from "@/lib/supabase/server";
import type { AvatarMap } from "@/features/avatar/store";
import type { TodayState } from "@/features/checkin/types";
import type { WeekState } from "@/features/progression/types";
import type { FeedItem } from "@/features/review/types";

export type LeagueSnapshot = {
  today: TodayState; week: WeekState; feed: FeedItem[]; urls: Record<string, string>;
  /** Pictures of everyone the caller can see; null if they could not be loaded. */
  avatars: AvatarMap | null;
};
export async function withProofUrls(client: Awaited<ReturnType<typeof createClient>>, data: unknown): Promise<LeagueSnapshot> {
  const snapshot = data as LeagueSnapshot;
  const [urls, avatars] = await Promise.all([
    signProofUrls(client, snapshot.feed.flatMap(item => item.proofs.map(p => p.path))),
    loadAvatars(client),
  ]);
  return { ...snapshot, urls, avatars };
}
