"use client";

import { useState } from "react";
import { Icon } from "@/components/Icon";
import { usePhotoPicker } from "./usePhotoPicker";
import type { DayState, TodayState } from "./types";

export function TodayChecklist({ today, pendingId, error, feedback, onToggle, timeZone, localDemo }: {
  today: TodayState; pendingId: string | null; error: string | null; feedback: string; localDemo: boolean;
  onToggle: (habitId: string, date: string, file?: File) => Promise<void>; timeZone: string;
}) {
  const picker = usePhotoPicker();
  const [undo, setUndo] = useState<{ id: string; date: string; label: string } | null>(null);
  const total = today.habits.length;
  const date = new Date(`${today.date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });

  function habits(day: DayState) {
    return <ul className="habit-list">{day.habits.map((habit) => {
      const locked = habit.completed && habit.status !== "clear";
      const status = habit.status === "rejected" ? "Not counted · you can appeal below"
        : habit.status === "appealing" ? "Appeal under review · LP paused"
        : habit.status === "challenged" ? "Under review · LP still counts"
        : habit.status === "upheld" ? "Reviewed · win confirmed"
        : habit.completed ? "Win saved · tap to undo" : "Add a photo of your effort";
      return <li key={habit.habit_id}>
        <button type="button" aria-label={`${habit.label}${day.date !== today.date ? " (yesterday)" : ""}`}
          disabled={pendingId !== null || locked} aria-busy={pendingId === habit.habit_id}
          onClick={() => habit.completed ? setUndo({ id: habit.habit_id, date: day.date, label: habit.label })
            : picker.pick(file => { void onToggle(habit.habit_id, day.date, file); })}
          className={`habit-row ${habit.counts ? "habit-row-done" : ""}`}>
          <span className="habit-box" aria-hidden>{habit.counts ? <Icon name="check" size={17} /> : <span className="photo-plus">+</span>}</span>
          <span className="min-w-0"><span className="habit-label">{habit.label}</span><span className="habit-hint">{pendingId === habit.habit_id ? "Saving your photo…" : status}</span></span>
          <span className="habit-lp">{habit.counts ? "20 LP ✓" : habit.completed ? "0 LP" : "+20 LP"}</span>
        </button>
      </li>;
    })}</ul>;
  }

  return <section aria-labelledby="today-heading" className="card checklist-card" id="today">
    {picker.input}
    <div className="section-heading">
      <div><p className="eyebrow mb-2">{date}</p><h2 id="today-heading">Your little wins</h2></div>
      <span className="daily-count" aria-label={`${today.points} of ${total} habits complete`}>{today.points}/{total}</span>
    </div>
    <p className="small muted mb-4">Do the task. Snap a photo. Earn 20 LP.<br />Use the original camera photo with its date saved. Your league can see it; location metadata is removed.</p>
    {localDemo && <div className="sample-photo-note small">Testing without a camera? <a href="/api/local/sample-photo" download>Download a sample photo</a>, then choose it for a task. Each download is a new, clearly labeled test image.</div>}
    {habits(today)}
    {today.grace && <details className="grace-checklist mt-4"><summary>Yesterday’s late check-ins · until 2 am</summary><p className="small muted mt-2">Choose a photo taken yesterday. Its capture date decides which day earns LP.</p>{habits(today.grace)}</details>}
    {undo && <div className="undo-confirm mt-3" role="group" aria-label="Undo check-in">
      <p className="small">Undo “{undo.label}”? Its photo and 20 LP will be removed.</p>
      <div className="flex gap-2 mt-2"><button className="btn-small btn-danger" disabled={pendingId !== null} onClick={async () => { await onToggle(undo.id, undo.date); setUndo(null); }}>Undo check-in</button><button className="btn-small" disabled={pendingId !== null} onClick={() => setUndo(null)}>Keep my win</button></div>
    </div>}
    <div className={`lp-feedback mt-3 ${feedback ? "active" : ""}`} role="status" aria-live="polite">{feedback}</div>
    {error && <p role="alert" className="form-error mt-2">{error}</p>}
    {today.points === total && <div className="daily-finish"><strong>That&apos;s your day, done.</strong><p>Go enjoy it. Your next little wins arrive tomorrow.</p></div>}
    <p className="checklist-footer"><Icon name="clock" size={13} /><span>Fresh tasks at midnight · {timeZone.replaceAll("_", " ")}</span></p>
  </section>;
}
