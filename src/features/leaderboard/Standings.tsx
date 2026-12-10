import { formatWeekRange } from "./format";
import type { StandingsState } from "./types";

export function Standings({ standings }: { standings: StandingsState }) {
  return (
    <section aria-labelledby="standings-heading" className="card">
      <div className="flex items-baseline justify-between">
        <h2 id="standings-heading" className="text-lg font-bold">
          Standings
        </h2>
        <p className="text-xs text-slate-400">{formatWeekRange(standings.week_start, standings.week_end)}</p>
      </div>
      <ol className="mt-4 space-y-2">
        {standings.rows.map((row) => (
          <li
            key={row.user_id}
            className={`flex items-center gap-3 rounded-xl px-3 py-2.5 ${
              row.is_me ? "bg-lime-300/10 ring-1 ring-lime-300/40" : "bg-white/5"
            }`}
          >
            <span className="w-6 text-center text-sm font-black text-lime-300">{row.rank}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate">
                {row.display_name}
                {row.is_me && <span className="ml-2 text-xs text-slate-400">you</span>}
              </span>
              <span className="block text-xs text-slate-400" title="Votes that matched the league's final decision">
                {row.trust} trust
              </span>
            </span>
            <span className="font-bold tabular-nums">
              {row.points} <span className="text-xs font-normal text-slate-400">pts</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-xs text-slate-400">Rejected check-ins don&apos;t count. A new week starts every Monday; trust carries over.</p>
    </section>
  );
}
