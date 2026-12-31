"use client";

import { useMemo, useState } from "react";
import { RankCrest } from "@/components/RankCrest";
import { rankProgress, LP_PER_CHECKIN } from "@/features/progression/ranks";
import type { WeekState } from "@/features/progression/types";
import { setHabitPillar } from "../actions";
import { Segmented, Sheet, shortDate, useGrowIn } from "../ui";
import type { CalendarMonth, MyStats } from "../types";
import { Hexagon } from "./Hexagon";
import { HABIT_PILLARS, PillarInfoSheet, PillarLegend } from "./PillarInfo";
import { PillarCreature } from "./PillarCreature";
import { CalendarView } from "./Calendar";
import { STAGE_AT, guessPillar, pillarStates, type PillarState } from "./pillars";

type View = "hexagon" | "calendar" | "numbers";
const VIEWS: { id: View; label: string }[] = [{ id: "hexagon", label: "Hexagon" }, { id: "calendar", label: "Calendar" }, { id: "numbers", label: "Numbers" }];
const place = (v: View) => VIEWS.findIndex((x) => x.id === v);

export function StatsTab({ leagueId, today, stats, week, onStats, onError }: {
  leagueId: string; today: string; stats: MyStats; week: WeekState; onStats: (s: MyStats) => void; onError: (msg: string) => void;
}) {
  const [view, setView] = useState<View>("hexagon");
  /** Which side the next view slides in from: 1 right, -1 left, 0 on first open. */
  const [from, setFrom] = useState(0);
  const [months] = useState(() => new Map<string, CalendarMonth>());
  const states = useMemo(() => pillarStates(stats), [stats]);
  const [picked, setPicked] = useState<number | null>(null);
  const [info, setInfo] = useState<number | null>(null);
  const myWeek = week.members.find((m) => m.is_me);
  const rank = rankProgress(myWeek?.points ?? 0, week.habit_count);
  const strongest = [...states].sort((a, b) => b.points - a.points)[0];

  async function move(habitId: string, pillar: string) {
    const before = stats;
    const habit = stats.habits.find((h) => h.habit_id === habitId);
    const guess = habit?.default_pillar ?? guessPillar(habit?.label ?? "");
    const saved = pillar === guess ? null : pillar;
    onStats({ ...stats, habits: stats.habits.map((h) => h.habit_id === habitId ? { ...h, pillar: (saved ?? h.default_pillar ?? null) as MyStats["habits"][number]["pillar"] } : h) });
    const res = await setHabitPillar(habitId, saved);
    if (!res.ok) { onStats(before); onError(res.error); }
  }

  return <div className="tab-page">
    <header className="tab-head">
      <div className="min-w-0"><p className="tab-kicker">{rank.rank.name} · {rank.lp} LP this week</p><h1 className="tab-title">Stats</h1></div>
      <RankCrest level={rank.index} size={46} />
    </header>

    <Segmented label="Stats view" value={view} options={VIEWS}
      onChange={(next) => { setFrom(Math.sign(place(next) - place(view))); setView(next); }} />

    <div key={view} className="sub-view" style={{ "--from": from } as React.CSSProperties}>{view === "hexagon" ? <>
      <section className="panel hex-panel">
        <Hexagon states={states} onPick={setPicked} onInfo={setInfo} label="Your pillars" />
        <p className="hex-caption">{strongest.points > 0
          ? <>Strongest: <strong style={{ color: strongest.pillar.deep }}>{strongest.pillar.name}</strong> · {strongest.pillar.stages[strongest.stage]}</>
          : "Check in to hatch your first creature."}<br /><span className="tiny">Tap a dot for its score, or a pillar&apos;s name to see what counts.</span></p>
      </section>
      <div className="pillar-grid">
        {states.map((s, i) => <div key={s.pillar.id} className="pillar-card"
          style={{ ["--p" as string]: s.pillar.color, ["--pl" as string]: s.pillar.light, ["--pd" as string]: s.pillar.deep }}>
          <button type="button" className="pillar-main" onClick={() => setPicked(i)} aria-label={`${s.pillar.name}: ${s.pillar.stages[s.stage]}, level ${s.stage + 1}. Open evolution`}>
            <PillarCreature pillar={s.pillar.id} stage={s.stage} size={62} />
            <span className="pillar-meta">
              <span className="pillar-name">{s.pillar.name}</span>
              <span className="pillar-stage">{s.pillar.stages[s.stage]} <small>Lv {s.stage + 1}</small></span>
              <PillarBar progress={s.progress} />
              <span className="pillar-next">{s.next === null ? "Max form" : `${s.points}/${s.next}`}</span>
            </span>
          </button>
          <button type="button" className="pillar-i" onClick={() => setInfo(i)} aria-label={`What counts toward ${s.pillar.name}`}>i</button>
        </div>)}
      </div>
      <details className="panel legend-panel"><summary>What grows each pillar</summary><PillarLegend states={states} onInfo={setInfo} /></details>
    </> : view === "calendar" ? <CalendarView leagueId={leagueId} today={today} habitCount={week.habit_count} months={months} />
      : <Numbers stats={stats} week={week} />}</div>

    <EvolutionSheet state={picked === null ? null : states[picked]} onClose={() => setPicked(null)} habits={stats.habits} onMove={move} />
    <PillarInfoSheet state={info === null ? null : states[info]} habits={stats.habits} onClose={() => setInfo(null)} />
  </div>;
}

function PillarBar({ progress }: { progress: number }) {
  const { ref, grow } = useGrowIn<HTMLSpanElement>();
  return <span ref={ref} className={`mini-track ${grow}`}><span style={{ width: `${Math.round(progress * 100)}%` }} /></span>;
}

function Numbers({ stats, week }: { stats: MyStats; week: WeekState }) {
  const me = week.members.find((m) => m.is_me);
  const bars = [...week.history].reverse().map((h) => ({ label: shortDate(h.week_start), lp: h.points * LP_PER_CHECKIN }))
    .concat([{ label: "This week", lp: (me?.points ?? 0) * LP_PER_CHECKIN }]);
  const { ref, grow } = useGrowIn<HTMLDivElement>();
  const max = Math.max(1, ...bars.map((b) => b.lp));
  const tiles: [string, string | number, string][] = [
    ["All-time LP", stats.total_points * LP_PER_CHECKIN, `${stats.total_points} check-ins`],
    ["Current streak", `${stats.current_streak}d`, stats.rest_today ? "Resting today, streak safe" : stats.current_streak ? "Keep it alive today" : "Start one today"],
    ["Best streak", `${stats.best_streak}d`, "Days in a row"],
    ["Active days", stats.active_days, stats.first_day ? `Since ${shortDate(stats.first_day)}` : "No wins yet"],
    ["Days shared", stats.shared_days, "You + a friend"],
    ["High-fives", `${stats.cheers_sent} / ${stats.cheers_received}`, "Sent / received"],
    ["Best week", `${week.best_points * LP_PER_CHECKIN} LP`, `${stats.weeks_played} weeks played`],
    ["Trust", me?.trust ?? 0, "Fair review votes"],
  ];
  return <>
    <div className="tile-grid">{tiles.map(([label, value, note]) => <div className="tile" key={label}>
      <span className="tile-label">{label}</span><strong className="tile-value">{value}</strong><span className="tile-note">{note}</span>
    </div>)}</div>
    <section className="panel">
      <h2 className="panel-title">LP by week</h2>
      <div ref={ref} className={`bars ${grow}`} role="img" aria-label={bars.map((b) => `${b.label}: ${b.lp} LP`).join(", ")}>
        {bars.map((b, i) => <div className="bar-col" key={b.label}>
          <span className="bar-val">{b.lp}</span>
          <div className={`bar ${i === bars.length - 1 ? "bar-now" : ""}`} style={{ height: `${Math.max(4, (b.lp / max) * 100)}%`, transitionDelay: `${i * 45}ms` }} />
          <span className="bar-label">{b.label}</span>
        </div>)}
      </div>
    </section>
    <section className="panel">
      <h2 className="panel-title">Each habit</h2>
      <ul className="habit-stats">{stats.habits.map((h) => <li key={h.habit_id}>
        <span className="min-w-0 truncate">{h.label}{h.retired && <small className="muted-2"> · retired</small>}</span><span className="muted-2">{h.week} this week</span><strong>{h.total}</strong>
      </li>)}</ul>
    </section>
  </>;
}

function EvolutionSheet({ state, onClose, habits, onMove }: {
  state: PillarState | null; onClose: () => void; habits: MyStats["habits"]; onMove: (habitId: string, to: string) => void;
}) {
  if (!state) return null;
  const p = state.pillar;
  const habitPillar = p.id !== "heart" && p.id !== "grit";
  const mine = habits.filter((h) => (h.pillar ?? guessPillar(h.label)) === p.id);
  return <Sheet open onClose={onClose} title={`${p.name} · ${p.stages[state.stage]}`} tall>
    <div className="pillar-hero" style={{ background: p.light }}>
      <PillarCreature pillar={p.id} stage={state.stage} size={140} />
      <p style={{ color: p.deep }}>{p.blurb}</p>
      <p className="small">{state.next === null ? `${state.points} points · final form reached` : `${state.points} points · ${state.next - state.points} more to ${p.stages[state.stage + 1]}`}</p>
    </div>
    <h3 className="sheet-sub">Evolution</h3>
    <ol className="evo-line">{p.stages.map((name, i) => <li key={name} className={i <= state.stage ? "got" : ""}>
      <PillarCreature pillar={p.id} stage={i} size={54} locked={i > state.stage} title={i > state.stage ? `Locked form ${i + 1}` : undefined} />
      <span>{i > state.stage ? "???" : name}</span><small>{STAGE_AT[i]} pts</small>
    </li>)}</ol>
    {habitPillar && <>
      <h3 className="sheet-sub">Your habits here</h3>
      {mine.length ? <ul className="feed-list">{mine.map((h) => <li key={h.habit_id}>
        <span>{h.label}</span>
        <label className="move-select"><span className="sr-only">Move {h.label} to another pillar</span>
          <select value={p.id} onChange={(e) => onMove(h.habit_id, e.target.value)}>
            {HABIT_PILLARS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select></label>
      </li>)}</ul> : <p className="small muted-2">No habits here yet. Move one in from another pillar.</p>}
      <p className="tiny muted-2 mt-2">Moving a habit is saved to your account, so friends see the same hexagon you do.</p>
    </>}
  </Sheet>;
}
