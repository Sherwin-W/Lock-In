import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { siteOrigin } from "@/lib/site";
import { InviteCard } from "@/features/league/InviteCard";
import { LeagueExperience } from "@/features/progression/LeagueExperience";
import { withProofUrls } from "@/lib/league-snapshot";
import { isLocalMode } from "@/lib/local/mode";
import LeagueSkeleton from "@/components/LeagueSkeleton";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function LeagueContent({ id, name, timeZone, isOwner }: { id: string; name: string; timeZone: string; isOwner: boolean }) {
  const client = await createClient();
  const { data, error } = await client.rpc("league_snapshot", { p_league_id: id });
  if (error) throw new Error("Could not load your league. Please try again.");
  const snapshot = await withProofUrls(client, data);
  let token: string | null = null;
  if (isOwner) {
    const { data } = await client.from("league_invites").select("token").eq("league_id", id).is("revoked_at", null).order("created_at", { ascending: false }).limit(1).maybeSingle();
    token = data?.token ?? null;
  }
  return <LeagueExperience localDemo={isLocalMode()} leagueName={name} leagueId={id} timeZone={timeZone} initial={snapshot} invite={isOwner ? <InviteCard leagueId={id} origin={await siteOrigin()} initialToken={token} /> : null} />;
}

export default async function LeaguePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const client = await createClient();
  const { data: auth } = await client.auth.getUser();
  const { data: league } = await client.from("leagues").select("id, name, time_zone, created_by").eq("id", id).maybeSingle();
  // Resolve membership before streaming, preserving a real HTTP 404 for outsiders.
  if (!league) notFound();
  return <>
    <Link href="/" className="back-link">← Your leagues</Link>
    <Suspense fallback={<LeagueSkeleton />}><LeagueContent id={id} name={league.name ?? "Your league"} timeZone={league.time_zone ?? "UTC"} isOwner={auth.user?.id === league.created_by} /></Suspense>
  </>;
}
