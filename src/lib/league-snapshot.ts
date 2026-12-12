import { signProofUrls } from "@/lib/proofs";
import type { createClient } from "@/lib/supabase/server";
import type { TodayState } from "@/features/checkin/types";
import type { WeekState } from "@/features/progression/types";
import type { FeedItem } from "@/features/review/types";

export type LeagueSnapshot = {
  today: TodayState; week: WeekState; feed: FeedItem[]; urls: Record<string, string>;
};
export async function withProofUrls(client: Awaited<ReturnType<typeof createClient>>, data: unknown): Promise<LeagueSnapshot> {
  const snapshot = data as LeagueSnapshot;
  return { ...snapshot, urls: await signProofUrls(client, snapshot.feed.flatMap(item => item.proofs.map(p => p.path))) };
}
