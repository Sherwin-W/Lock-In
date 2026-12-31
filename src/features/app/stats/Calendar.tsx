"use client";

import { useEffect, useState } from "react";
import { getCalendar } from "../data";
import type { CalendarMonth } from "../types";
import { AppIcon, Sheet } from "../ui";

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];
const iso = (d: Date) => d.toISOString().slice(0, 10);
const addMonths = (month: string, n: number) => { const d = new Date(`${month}T12:00:00Z`); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n); return iso(d); };
const monthLabel = (month: string) => new Date(`${month}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const dayLabel = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });

/** Month heatmap of the days you showed up. Tap a day to see its photos. */
export function CalendarView({ leagueId, today, habitCount, months }: {
  leagueId: string; today: string; habitCount: number;
  /** Months already loaded, so coming back to one shows it at once. */
  months: Map<string, CalendarMonth>;
}) {
  const thisMonth = `${today.slice(0, 7)}-01`;
  const [month, setMonth] = useState(thisMonth);
  const [data, setData] = useState<CalendarMonth | null>(months.get(thisMonth) ?? null);
  const [error, setError] = useState<string | null>(null);
  const [firstDay, setFirstDay] = useState(data?.first_day ?? null);
  const [attempt, setAttempt] = useState(0);
  const [openDay, setOpenDay] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setData(months.get(month) ?? null); setError(null);
    void getCalendar(leagueId, month).then((r) => { if (!live) return; if (r.ok) { months.set(month, r.data); setData(r.data); setFirstDay(r.data.first_day); } else setError(r.error); })
      .catch(() => { if (live) setError("Couldn't load your calendar. Check your connection."); });
    return () => { live = false; };
  }, [leagueId, month, months, attempt]);

  const first = new Date(`${month}T12:00:00Z`);
  const lead = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const cells = Array.from({ length: lead + days }, (_, i) => i < lead ? null : `${month.slice(0, 8)}${String(i - lead + 1).padStart(2, "0")}`);
  const byDay = new Map<string, CalendarMonth["checkins"]>();
  for (const c of data?.checkins ?? []) byDay.set(c.date, [...(byDay.get(c.date) ?? []), c]);
  const rest = new Set(data?.rest_days ?? []);
  const firstMonth = firstDay ? `${firstDay.slice(0, 7)}-01` : thisMonth;
  const shownDays = [...byDay.keys()].length;
  const open = openDay ? byDay.get(openDay) ?? [] : [];

  return <section className="panel" aria-labelledby="cal-title">
    <div className="panel-row">
      <button type="button" className="icon-btn small" aria-label="Previous month" disabled={month <= firstMonth} onClick={() => setMonth(addMonths(month, -1))}><AppIcon name="back" size={18} /></button>
      <h2 id="cal-title" className="panel-title">{monthLabel(month)}</h2>
      <button type="button" className="icon-btn small" aria-label="Next month" disabled={month >= thisMonth} onClick={() => setMonth(addMonths(month, 1))}><AppIcon name="chevron" size={18} /></button>
    </div>
    <div className="cal-grid" role="group" aria-label={`Your days in ${monthLabel(month)}`} aria-busy={!data && !error}>
      {WEEKDAYS.map((d, i) => <span key={i} className="cal-head" aria-hidden>{d}</span>)}
      {cells.map((day, i) => {
        if (!day) return <span key={`x${i}`} aria-hidden />;
        if (!data) return <span key={day} className={`cal-day ${error ? "" : "skeleton"}`} aria-hidden />;
        const list = byDay.get(day) ?? [];
        const n = list.filter((c) => c.counts).length;
        const level = n === 0 ? 0 : Math.min(4, Math.ceil((n / Math.max(1, habitCount)) * 4));
        const label = `${dayLabel(day)}: ${n ? `${n} check-in${n === 1 ? "" : "s"}` : rest.has(day) ? "rest day" : "no check-ins"}`;
        return list.length
          ? <button key={day} type="button" className={`cal-day l${level} ${day === today ? "today" : ""}`} aria-label={label} onClick={() => setOpenDay(day)}>{Number(day.slice(8))}</button>
          : <span key={day} role="img" aria-label={label} className={`cal-day ${day > today ? "future" : ""} ${day === today ? "today" : ""} ${rest.has(day) ? "rest" : ""}`}>
            {rest.has(day) ? <AppIcon name="moon" size={13} filled /> : Number(day.slice(8))}</span>;
      })}
    </div>
    {error && <p className="form-error mt-2" role="alert">{error} <button type="button" className="text-btn" onClick={() => setAttempt((n) => n + 1)}>Try again</button></p>}
    <div className="cal-legend small muted-2"><span>Less</span>{[1, 2, 3, 4].map((l) => <span key={l} className={`cal-swatch l${l}`} aria-hidden />)}<span>More</span>
      <span className="ml-3"><AppIcon name="moon" size={12} filled /> Rest day</span></div>
    {data && <p className="small muted-2 mt-1">{shownDays ? `You showed up ${shownDays} ${shownDays === 1 ? "day" : "days"} this month.` : "No check-ins this month yet."}</p>}

    <Sheet open={!!openDay} onClose={() => setOpenDay(null)} title={openDay ? dayLabel(openDay) : ""}>
      <ul className="cal-photos">{open.map((c) => <li key={c.checkin_id}>
        {/* eslint-disable-next-line @next/next/no-img-element -- authorized short-lived URL */}
        {c.url ? <img src={c.url} alt={`Your photo for ${c.habit_label}`} /> : <span className="cal-nophoto"><AppIcon name={c.kind === "video" ? "video" : "check"} size={24} /></span>}
        <span><strong>{c.habit_label}</strong>{c.kind === "video" && <small>Video</small>}{c.caption && <small>“{c.caption}”</small>}</span>
      </li>)}</ul>
    </Sheet>
  </section>;
}
