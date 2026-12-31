import { Suspense } from "react";
import Link from "next/link";
import { LinkBusy } from "@/components/LinkBusy";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { CreateLeagueForm } from "@/features/league/CreateLeagueForm";
import { StandaloneProfilePhoto } from "@/features/avatar/ProfilePhoto";
import { loadAvatars } from "@/lib/avatars";
import { DisplayNameForm } from "@/features/league/DisplayNameForm";
import { signOut } from "@/features/auth/actions";
import { RankCrest } from "@/components/RankCrest";
import { Icon } from "@/components/Icon";
import { rankProgress } from "@/features/progression/ranks";
import type { WeekState } from "@/features/progression/types";

export const dynamic = "force-dynamic";
export default async function HomePage() {
  const client = await createClient();
  const { user } = (await client.auth.getUser()).data;
  if (!user) redirect("/login");
  return <Suspense fallback={<HomeSkeleton />}><Home user={user} /></Suspense>;
}

/** The home page's shape while the leagues load. */
function HomeSkeleton() {
  return <div role="status" aria-busy="true"><span className="sr-only">Loading your leagues…</span>
    <div className="page-heading" aria-hidden><div><div className="skeleton" style={{ width: 150, height: 12 }} /><div className="skeleton" style={{ width: 220, height: 38, margin: "10px 0 12px" }} /><div className="skeleton" style={{ width: 260, height: 14 }} /></div></div>
    <div className="dashboard-grid" aria-hidden><div className="stack">
      <div className="skeleton" style={{ width: 130, height: 24 }} />
      <div className="league-list">{[0, 1].map((i) => <div key={i} className="card" style={{ minHeight: 170 }}><div className="league-link-top">
        <div className="skeleton" style={{ width: 64, height: 64 }} /><div className="flex-1"><div className="skeleton" style={{ width: "60%", height: 20 }} /><div className="skeleton mt-2" style={{ width: "40%", height: 12 }} /></div></div></div>)}</div>
    </div></div>
  </div>;
}

async function Home({ user }: { user: { id: string } }) {
  const client = await createClient();
  const [{ data: leagues }, { data: profile }, avatars] = await Promise.all([
    client.from("leagues").select("id, name, time_zone").order("created_at", { ascending: false }),
    client.from("profiles").select("display_name").maybeSingle(),
    loadAvatars(client),
  ]);
  const cards = await Promise.all((leagues ?? []).map(async (league) => {
    const { data } = await client.rpc("league_week", { p_league_id: league.id });
    return { league, week: data as WeekState | null };
  }));
  const name = profile?.display_name || "friend";
  return <>
    <div className="page-heading"><div><p className="eyebrow">Your everyday adventure</p><h1>Hey, {name}.</h1><p className="muted small">Little wins feel bigger when you share them.</p></div><span className="pill"><Icon name="leaf" size={14} />A little better, together</span></div>
    <div className="dashboard-grid">
      <div className="stack">
        <section aria-labelledby="leagues-heading">
          <div className="section-heading"><h2 id="leagues-heading">Your leagues</h2><span className="eyebrow">{cards.length} active</span></div>
          {cards.length ? <div className="league-list">{cards.map(({ league, week }) => {
            const me = week?.members.find((m) => m.is_me);
            const rank = rankProgress(me?.points ?? 0, week?.habit_count ?? 1);
            return <Link href={`/league/${league.id}`} className="card league-link" key={league.id}><LinkBusy />
              <div className="league-link-top"><RankCrest level={rank.index} size={64} /><div className="min-w-0 flex-1"><h3>{league.name}</h3><p className="muted small">{rank.rank.name} · {week?.members.length ?? 1} {(week?.members.length ?? 1) === 1 ? "player · invite your person" : "friends in this together"}</p></div><Icon name="arrow" /></div>
              <div className="league-link-foot"><span>{me?.today_points === week?.habit_count ? "All done for today. Nicely played." : `${me?.today_points ?? 0}/${week?.habit_count ?? "?"} little wins today`}</span><strong>{rank.lp} LP this week</strong></div>
            </Link>;
          })}</div> : <div className="card welcome-card"><p className="eyebrow mb-3">Your next chapter</p><h2>Good habits.<br />Great company.</h2><p>Pick a few daily habits. Invite your person. See how far a week can take you.</p><a href="#create-league" className="btn-primary">Start your first league <Icon name="arrow" size={16} /></a><RankCrest level={1} size={140} className="welcome-mascot" /></div>}
        </section>
        <section className="card"><p className="eyebrow mb-4">A simple rhythm</p><div className="grid grid-cols-3 gap-4">{[["01", "Show up", "Check off a little win."], ["02", "Grow together", "Bring a friend along."], ["03", "Level up", "New crests. Every week."]].map(([n, title, text]) => <div key={n}><span className="text-xl font-semibold text-[#7f669b] display">{n}</span><h3 className="mt-2 text-sm">{title}</h3><p className="muted mt-1 text-xs">{text}</p></div>)}</div></section>
      </div>
      <aside>
        <details className="card create-section" id="create-league" open={!cards.length}>
          <summary>Start a league <span className="muted">＋</span></summary>
          <p className="small muted mb-5">Choose things you actually want to do. Start small; invite a friend after.</p>
          <CreateLeagueForm />
        </details>
        <section className="card profile-card"><p className="eyebrow mb-4">How your friends see you</p><div className="mb-4 flex justify-center"><StandaloneProfilePhoto me={{ id: user.id, name }} avatars={avatars} /></div><DisplayNameForm current={profile?.display_name ?? ""} />
          <form action={signOut} className="mt-5 border-t border-[var(--line)] pt-3"><button type="submit" className="text-button text-sm">Sign out</button></form></section>
      </aside>
    </div>
  </>;
}
