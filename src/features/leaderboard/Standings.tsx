import { Avatar } from "@/features/avatar/Avatar";
import { formatWeekRange } from "./format";
import type { StandingsState } from "./types";

export function Standings({ standings }: { standings: StandingsState }) {
  return <section aria-labelledby="standings-heading" className="card standings-card">
    <div className="section-heading"><h2 id="standings-heading">A friendly race</h2><span className="eyebrow">This week</span></div>
    <ol className="space-y-1">{standings.rows.map((row) => <li key={row.user_id} className={`standings-row ${row.is_me ? "me" : ""}`}>
      <span className="standings-place">{row.rank}</span><Avatar name={row.display_name} seed={row.user_id} size={34} />
      <span className="min-w-0 flex-1 text-sm font-semibold break-words">{row.display_name} {row.is_me && <span className="muted ml-1 text-[10px] font-normal">you</span>}</span>
      <span className="standings-points">{row.points * 20} <small>LP</small><small className="trust-score">{row.trust ?? 0} trust</small></span>
    </li>)}</ol>
    <p className="small muted mt-3">Trust rewards accurate reviews in leagues with 4+ friends. It stays separate from LP.</p>
    <p className="muted mt-4 text-[11px]">{formatWeekRange(standings.week_start, standings.week_end)} · Updates while you&apos;re here. Ties share a place.</p>
  </section>;
}
