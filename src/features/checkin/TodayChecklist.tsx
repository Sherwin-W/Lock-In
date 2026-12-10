"use client";

import { Icon } from "@/components/Icon";
import type { TodayState } from "./types";

export function TodayChecklist({ today, pendingId, error, feedback, onToggle, timeZone }: {
  today: TodayState; pendingId: string | null; error: string | null; feedback: string;
  onToggle: (habitId: string, completed: boolean) => void; timeZone: string;
}) {
  const total = today.habits.length;
  const date = new Date(`${today.date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
  return <section aria-labelledby="today-heading" className="card checklist-card" id="today">
    <div className="section-heading">
      <div><p className="eyebrow mb-2">{date}</p><h2 id="today-heading">Your little wins</h2></div>
      <span className="daily-count" aria-label={`${today.points} of ${total} habits complete`}>{today.points}/{total}</span>
    </div>
    <ul className="habit-list">{today.habits.map((habit) => <li key={habit.habit_id}>
      <button type="button" role="checkbox" aria-checked={habit.completed} aria-label={habit.label}
        disabled={pendingId !== null} aria-busy={pendingId === habit.habit_id}
        onClick={() => onToggle(habit.habit_id, !habit.completed)} className={`habit-row ${habit.completed ? "habit-row-done" : ""}`}>
        <span className="habit-box" aria-hidden>{habit.completed && <Icon name="check" size={17} />}</span>
        <span className="min-w-0"><span className="habit-label">{habit.label}</span><span className="habit-hint">{pendingId === habit.habit_id ? "Saving your win…" : habit.completed ? "Done · tap to undo" : "Tap after you do it"}</span></span>
        <span className="habit-lp">{habit.completed ? "20 LP ✓" : "+20 LP"}</span>
      </button>
    </li>)}</ul>
    <div className={`lp-feedback mt-3 ${feedback ? "active" : ""}`} role="status" aria-live="polite">{feedback}</div>
    {error && <p role="alert" className="form-error mt-2">{error} Tap the habit to try again.</p>}
    {today.points === total && <div className="daily-finish"><strong>That&apos;s your day, done.</strong><p>Go enjoy it. Your next little wins arrive tomorrow.</p></div>}
    <p className="checklist-footer"><Icon name="clock" size={13} /><span>Fresh tasks at midnight · {timeZone.replaceAll("_", " ")}</span></p>
  </section>;
}
