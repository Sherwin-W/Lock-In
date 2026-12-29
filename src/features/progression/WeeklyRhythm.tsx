import { Icon } from "@/components/Icon";
import { RankCrest } from "@/components/RankCrest";
import { formatWeekRange } from "@/features/leaderboard/format";
import { rankProgress } from "./ranks";
import type { WeekState } from "./types";

const dayNames = ["M", "T", "W", "T", "F", "S", "S"];
export function WeeklyRhythm({ week, timeZone }: { week: WeekState; timeZone: string }) {
  const activeDays = week.days.filter((day) => day.points > 0).length;
  const reset = new Date(week.resets_at).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone });
  const history = week.history.filter((past) => past.points > 0);
  const best = rankProgress(week.best_points, week.habit_count);
  return <section className="card rhythm-card" aria-labelledby="rhythm-heading">
    <div className="section-heading"><h2 id="rhythm-heading">Your weekly rhythm</h2><span className="pill">{activeDays} / 7 days</span></div>
    <p className="small muted">A day counts when you complete one little win. Every return matters.</p>
    <div className="week-dots">{week.days.map((day, i) => <div key={day.date} className={`week-day ${day.points ? "active" : ""} ${day.date === week.today ? "current" : ""}`} aria-label={`${day.date}: ${day.points} check-ins${day.date === week.today ? ", today" : ""}`}>
      <span>{dayNames[i]}</span><span className="day-dot">{day.points ? <Icon name="check" size={15} /> : day.date > week.today ? "·" : "—"}</span><span>{day.date === week.today ? "Today" : Number(day.date.slice(-2))}</span>
    </div>)}</div>
    <div className="mt-5 rounded-xl bg-[#f4f1f7] p-4"><p className="small font-semibold">Fresh start: {reset} at midnight</p><p className="muted mt-1 text-[11px]">{timeZone.replaceAll("_", " ")} · Weekly LP, crests, and the shared quest start anew. Your past weeks and personal best stay here.</p></div>
    <details className="mt-5"><summary className="text-button flex items-center justify-between">Your past weeks <span aria-hidden>＋</span></summary>
      {history.length ? <div>{history.map((past) => {
        const rank = rankProgress(past.points, week.habit_count);
        return <div className="history-row" key={past.week_start}><RankCrest level={rank.index} size={43} /><div className="history-meta"><p className="text-xs font-semibold">{formatWeekRange(past.week_start, past.week_end)}</p><p className="muted text-[11px] mt-1">{past.active_days} active days · {past.shared_days} shared days</p></div><span className="text-sm font-semibold">{rank.lp} LP</span></div>;
      })}<p className="muted text-[11px] mt-2">Showing your active weeks from the last four weeks.</p></div> : <p className="muted small py-3">Your first chapter is still being written. Next Monday, this week&apos;s wins will be waiting here.</p>}
      <div className="flex items-center gap-3 border-t border-[#e7e3ec] mt-3 pt-4"><RankCrest level={best.index} size={40} /><div><p className="eyebrow">Personal best week</p><p className="text-sm font-semibold mt-1">{best.rank.name} · {best.lp} LP</p></div></div>
    </details>
  </section>;
}
