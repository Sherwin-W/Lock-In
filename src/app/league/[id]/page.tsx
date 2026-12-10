import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { siteOrigin } from "@/lib/site";
import { TodayChecklist } from "@/features/checkin/TodayChecklist";
import type { TodayState } from "@/features/checkin/types";
import { Standings } from "@/features/leaderboard/Standings";
import type { StandingsState } from "@/features/leaderboard/types";
import { InviteCard } from "@/features/league/InviteCard";
import { ProofFeed } from "@/features/review/ProofFeed";
import type { FeedItem } from "@/features/review/types";
import { signProofUrls } from "@/lib/proofs";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function LeaguePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  // RLS: non-members get no row.
  const { data: league } = await supabase
    .from("leagues")
    .select("id, name, time_zone, created_by")
    .eq("id", id)
    .maybeSingle();
  if (!league) notFound();

  const [today, standings, feed] = await Promise.all([
    supabase.rpc("league_today", { p_league_id: id }),
    supabase.rpc("league_standings", { p_league_id: id }),
    supabase.rpc("league_feed", { p_league_id: id }),
  ]);
  if (today.error || standings.error || feed.error) notFound();
  const items = feed.data as FeedItem[];
  const urls = await signProofUrls(supabase, items.flatMap((i) => i.proofs.map((p) => p.path)));

  const isOwner = auth.user?.id === league.created_by;
  let token: string | null = null;
  if (isOwner) {
    const { data } = await supabase
      .from("league_invites")
      .select("token")
      .eq("league_id", id)
      .is("revoked_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    token = data?.token ?? null;
  }

  return (
    <>
      <div>
        <h1 className="text-2xl font-black">{league.name}</h1>
        <p className="text-xs text-slate-400">{league.time_zone}</p>
      </div>
      <TodayChecklist leagueId={id} initial={today.data as TodayState} />
      <Standings standings={standings.data as StandingsState} />
      <ProofFeed leagueId={id} items={items} urls={urls} />
      {isOwner && <InviteCard leagueId={id} origin={await siteOrigin()} initialToken={token} />}
    </>
  );
}
