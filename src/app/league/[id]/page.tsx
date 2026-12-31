import { Suspense } from "react";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { siteOrigin } from "@/lib/site";
import { InviteCard } from "@/features/league/InviteCard";
import { AppShell } from "@/features/app/AppShell";
import { TAB_IDS, type Friend, type MyStats, type TabId } from "@/features/app/types";
import { withProofUrls } from "@/lib/league-snapshot";
import type { Garden } from "@/features/garden/types";
import { isLocalMode } from "@/lib/local/mode";
import LeagueSkeleton from "@/components/LeagueSkeleton";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function LeagueContent({ id, name, timeZone, createdBy, userId, tab, leagueView, chat, gardenOpen }: {
  id: string; name: string; timeZone: string; createdBy: string; userId: string; tab: TabId; leagueView?: "wins"; chat: string | null; gardenOpen: boolean;
}) {
  const client = await createClient();
  const [snap, stats, friends, leagues, profile, garden] = await Promise.all([
    client.rpc("league_snapshot", { p_league_id: id }),
    client.rpc("my_stats", { p_league_id: id }),
    client.rpc("my_friends", {}),
    client.from("leagues").select("id, name").order("created_at", { ascending: false }),
    client.from("profiles").select("display_name").maybeSingle(),
    client.rpc("garden_state", { p_league_id: id }),
  ]);
  if (snap.error || stats.error) throw new Error("Could not load your league. Please try again.");
  const snapshot = await withProofUrls(client, snap.data);
  const isOwner = userId === createdBy;
  let token: string | null = null;
  if (isOwner) {
    const { data } = await client.from("league_invites").select("token").eq("league_id", id).is("revoked_at", null).order("created_at", { ascending: false }).limit(1).maybeSingle();
    token = data?.token ?? null;
  }
  const origin = await siteOrigin();
  return <AppShell leagueId={id} leagueName={name} timeZone={timeZone} createdBy={createdBy}
    me={{ id: userId, name: profile.data?.display_name ?? "You" }}
    initial={snapshot} initialStats={stats.data as MyStats} initialFriends={(friends.data ?? []) as Friend[]}
    leagues={(leagues.data ?? []).map((l) => ({ id: l.id as string, name: l.name as string }))}
    invite={isOwner ? <InviteCard leagueId={id} origin={origin} initialToken={token} /> : null}
    inviteUrl={token ? `${origin}/invite/${token}` : null} localDemo={isLocalMode()} initialTab={tab} initialLeagueView={leagueView} initialChat={chat}
    initialGarden={garden.error ? null : garden.data as Garden} gardenOpen={gardenOpen} />;
}

export default async function LeaguePage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; chat?: string; garden?: string }>;
}) {
  const [{ id }, { tab, chat, garden }] = await Promise.all([params, searchParams]);
  if (!UUID.test(id)) notFound();
  const client = await createClient();
  const [{ data: auth }, { data: league }] = await Promise.all([
    client.auth.getUser(),
    client.from("leagues").select("id, name, time_zone, created_by").eq("id", id).maybeSingle(),
  ]);
  // Resolve membership before streaming, preserving a real HTTP 404 for outsiders.
  if (!league || !auth.user) notFound();
  // ?tab=wins (old links) opens League's Wins section.
  const initialTab = tab === "wins" ? "league" : (TAB_IDS as readonly string[]).includes(tab ?? "") ? tab as TabId : "tasks";
  return <Suspense fallback={<LeagueSkeleton tab={initialTab} />}>
    <LeagueContent id={id} name={league.name ?? "Your league"} timeZone={league.time_zone ?? "UTC"}
      createdBy={league.created_by} userId={auth.user.id} tab={initialTab} leagueView={tab === "wins" ? "wins" : undefined}
      chat={chat && UUID.test(chat) ? chat : null} gardenOpen={garden === "open"} />
  </Suspense>;
}
