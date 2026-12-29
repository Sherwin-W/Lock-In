"use client";

import { useEffect, useMemo, useState } from "react";
import { RankCrest } from "@/components/RankCrest";
import { DisplayNameForm } from "@/features/league/DisplayNameForm";
import { rankProgress, LP_PER_CHECKIN } from "@/features/progression/ranks";
import type { WeekState } from "@/features/progression/types";
import { AppIcon, Avatar, Segmented, Sheet, shortDate, useDeviceState } from "../ui";
import { THEMES, THEME_KEY, type ThemeId } from "../theme";
import type { MyStats } from "../types";
import { Hexagon } from "./Hexagon";
import { PillarCreature } from "./PillarCreature";
import { PILLARS, STAGE_AT, guessPillar, pillarStates, type PillarId, type PillarState } from "./pillars";

type View = "hexagon" | "numbers";

export function StatsTab({ leagueId, me, stats, week }: {
  leagueId: string; me: { id: string; name: string }; stats: MyStats; week: WeekState;
}) {
  const [view, setView] = useState<View>("hexagon");
  const [overrides, setOverrides] = useDeviceState<Record<string, PillarId>>(`hl-pillars-${leagueId}`, {});
  const states = useMemo(() => pillarStates(stats, overrides), [stats, overrides]);
  const [picked, setPicked] = useState<number | null>(null);
  const [sheet, setSheet] = useState<"theme" | "name" | null>(null);
  const myWeek = week.members.find((m) => m.is_me);
  const rank = rankProgress(myWeek?.points ?? 0, week.habit_count);
  const strongest = [...states].sort((a, b) => b.points - a.points)[0];

  return <div className="tab-page">
    <header className="profile-head">
      <button type="button" className="profile-avatar" onClick={() => setSheet("name")} aria-label="Edit your display name">
        <Avatar name={me.name} seed={me.id} size={64} ring="var(--accent)" />
      </button>
      <div className="min-w-0 flex-1">
        <h1 className="tab-title">{me.name}</h1>
        <p className="tab-sub">{rank.rank.name} · {rank.lp} LP this week</p>
      </div>
      <RankCrest level={rank.index} size={46} />
      <button type="button" className="icon-btn" onClick={() => setSheet("theme")} aria-label="Appearance"><AppIcon name="gear" /></button>
    </header>

    <Segmented label="Stats view" value={view} onChange={setView}
      options={[{ id: "hexagon", label: "Hexagon" }, { id: "numbers", label: "Numbers" }]} />

    {view === "hexagon" ? <>
      <section className="panel hex-panel">
        <Hexagon states={states} onPick={setPicked} />
        <p className="hex-caption">{strongest.points > 0
          ? <>Strongest: <strong style={{ color: strongest.pillar.deep }}>{strongest.pillar.name}</strong> · {strongest.pillar.stages[strongest.stage]}</>
          : "Check in to hatch your first creature."}</p>
      </section>
      <div className="pillar-grid">
        {states.map((s, i) => <button key={s.pillar.id} type="button" className="pillar-card" onClick={() => setPicked(i)}
          style={{ ["--p" as string]: s.pillar.color, ["--pl" as string]: s.pillar.light, ["--pd" as string]: s.pillar.deep }}>
          <PillarCreature pillar={s.pillar.id} stage={s.stage} size={62} />
          <span className="pillar-meta">
            <span className="pillar-name">{s.pillar.name}</span>
            <span className="pillar-stage">{s.pillar.stages[s.stage]} <small>Lv {s.stage + 1}</small></span>
            <span className="mini-track"><span style={{ width: `${Math.round(s.progress * 100)}%` }} /></span>
            <span className="pillar-next">{s.next === null ? "Max form" : `${s.points}/${s.next}`}</span>
          </span>
        </button>)}
      </div>
    </> : <Numbers stats={stats} week={week} />}

    <PillarSheet state={picked === null ? null : states[picked]} onClose={() => setPicked(null)}
      habits={stats.habits} overrides={overrides} onMove={(habitId, to) => setOverrides((o) => ({ ...o, [habitId]: to }))} />

    <Sheet open={sheet === "theme"} onClose={() => setSheet(null)} title="Appearance"><ThemePicker /></Sheet>
    <Sheet open={sheet === "name"} onClose={() => setSheet(null)} title="How friends see you">
      <DisplayNameForm current={me.name} />
    </Sheet>
  </div>;
}

function Numbers({ stats, week }: { stats: MyStats; week: WeekState }) {
  const me = week.members.find((m) => m.is_me);
  const bars = [...week.history].reverse().map((h) => ({ label: shortDate(h.week_start), lp: h.points * LP_PER_CHECKIN }))
    .concat([{ label: "This week", lp: (me?.points ?? 0) * LP_PER_CHECKIN }]);
  const max = Math.max(1, ...bars.map((b) => b.lp));
  const tiles: [string, string | number, string][] = [
    ["All-time LP", stats.total_points * LP_PER_CHECKIN, `${stats.total_points} check-ins`],
    ["Current streak", `${stats.current_streak}d`, stats.current_streak ? "Keep it alive today" : "Start one today"],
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
      <div className="bars" role="img" aria-label={bars.map((b) => `${b.label}: ${b.lp} LP`).join(", ")}>
        {bars.map((b, i) => <div className="bar-col" key={b.label}>
          <span className="bar-val">{b.lp}</span>
          <div className={`bar ${i === bars.length - 1 ? "bar-now" : ""}`} style={{ height: `${Math.max(4, (b.lp / max) * 100)}%` }} />
          <span className="bar-label">{b.label}</span>
        </div>)}
      </div>
    </section>
    <section className="panel">
      <h2 className="panel-title">Each habit</h2>
      <ul className="habit-stats">{stats.habits.map((h) => <li key={h.habit_id}>
        <span className="min-w-0 truncate">{h.label}</span><span className="muted-2">{h.week} this week</span><strong>{h.total}</strong>
      </li>)}</ul>
    </section>
  </>;
}

function PillarSheet({ state, onClose, habits, overrides, onMove }: {
  state: PillarState | null; onClose: () => void; habits: MyStats["habits"];
  overrides: Record<string, PillarId>; onMove: (habitId: string, to: PillarId) => void;
}) {
  if (!state) return null;
  const p = state.pillar;
  const habitPillar = p.id !== "heart" && p.id !== "grit";
  const mine = habits.filter((h) => (overrides[h.habit_id] ?? guessPillar(h.label)) === p.id);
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
    <h3 className="sheet-sub">What feeds it</h3>
    {habitPillar ? <>
      {mine.length ? <ul className="feed-list">{mine.map((h) => <li key={h.habit_id}>
        <span>{h.label}</span>
        <label className="move-select"><span className="sr-only">Move {h.label} to another pillar</span>
          <select value={p.id} onChange={(e) => onMove(h.habit_id, e.target.value as PillarId)}>
            {PILLARS.filter((x) => x.id !== "heart" && x.id !== "grit").map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select></label>
      </li>)}</ul> : <p className="small muted-2">No habits here yet. Move one in from another pillar.</p>}
      <p className="tiny muted-2 mt-2">Habits are placed by their name. Use the menu to move one; that choice is saved on this device.</p>
    </> : <ul className="feed-list">{state.sources.map((s) => <li key={s}><span>{s}</span></li>)}</ul>}
  </Sheet>;
}

export function ThemePicker() {
  const [theme, setTheme] = useDeviceState<ThemeId>(THEME_KEY, "cream");
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  return <div className="theme-list" role="radiogroup" aria-label="Colour theme">
    {THEMES.map((t) => <button key={t.id} type="button" role="radio" aria-checked={theme === t.id}
      className={`theme-option ${theme === t.id ? "on" : ""}`} onClick={() => setTheme(t.id)}>
      <span className="swatches">{t.swatch.map((c) => <span key={c} style={{ background: c }} />)}</span>
      <span className="min-w-0 flex-1 text-left"><strong>{t.name}</strong><small>{t.note}</small></span>
      {theme === t.id && <AppIcon name="check" size={18} />}
    </button>)}
  </div>;
}
