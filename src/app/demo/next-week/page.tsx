import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient, getUser } from "@/lib/supabase/server";
import { isLocalMode } from "@/lib/local/mode";
import { RankPanel } from "@/features/progression/RankPanel";
import { WeeklyRhythm } from "@/features/progression/WeeklyRhythm";
import { AvatarScope } from "@/features/avatar/Avatar";
import { loadAvatars } from "@/lib/avatars";
import { Standings } from "@/features/leaderboard/Standings";
import type { WeekState } from "@/features/progression/types";
import { formatWeekRange } from "@/features/leaderboard/format";

export const dynamic = "force-dynamic";
export default async function NextWeekPreview() {
  if (!isLocalMode()) notFound();
  const user = await getUser();
  if (!user) notFound();
  const { getLocalDb } = await import("@/lib/local/client");
  const { prepareDemo } = await import("@/lib/local/demo");
  const db = await getLocalDb();
  const demo = await prepareDemo(db);
  if (user.id !== demo.alex && user.id !== demo.sam) notFound();
  // Read-only local fixture, running the real SQL reset calculation. Does not
  // change the server clock, check-ins, league membership or live sessions.
  const week = await db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: user.id })]);
    return (await tx.query<{ week: WeekState }>(`select public.league_week_on($1,
      public.week_start(public.local_date(now(),'America/Los_Angeles')) + 7) as week`, [demo.league])).rows[0].week;
  });
  const avatars = await loadAvatars(await createClient());
  return <AvatarScope avatars={avatars}>
    <Link href={`/league/${demo.league}`} className="back-link">← Back to the live demo</Link>
    <div className="page-heading"><div><p className="eyebrow">Read-only Monday preview · {formatWeekRange(week.week_start, week.week_end)}</p><h1>A fresh week.<br />Your wins stay with you.</h1><p className="small muted">This is what the next reset looks like. Your live demo data has not changed.</p></div></div>
    <div className="league-grid"><div className="stack"><section className="card"><p className="eyebrow mb-3">The Monday ritual</p><h2>New week. Same good company.</h2><ul className="small muted mt-5 space-y-3"><li>✓ Weekly LP and crests begin at zero for both friends.</li><li>✓ Daily habits are ready for a new check-in.</li><li>✓ The three-day shared quest starts fresh.</li><li>✓ Past weeks and your best crest remain in your history.</li></ul><Link href={`/league/${demo.league}`} className="btn-primary mt-6">Back to today</Link></section><WeeklyRhythm week={week} timeZone="America/Los_Angeles" /></div><aside className="stack"><RankPanel points={0} habitCount={week.habit_count} /><Standings standings={{ week_start: week.week_start, week_end: week.week_end, rows: week.members }} /></aside></div>
  </AvatarScope>;
}
