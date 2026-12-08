"use client";

import { useState } from "react";
import { setCheckin } from "./actions";
import type { TodayState } from "./types";

type Failure = { habitId: string; completed: boolean; message: string };

export function TodayChecklist({ leagueId, initial }: { leagueId: string; initial: TodayState }) {
  const [today, setToday] = useState(initial);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);

  async function apply(habitId: string, completed: boolean) {
    setPendingId(habitId);
    setFailure(null);
    try {
      const res = await setCheckin(leagueId, habitId, completed);
      if (res.ok) setToday(res.data);
      else setFailure({ habitId, completed, message: res.error });
    } catch {
      setFailure({ habitId, completed, message: "Couldn't reach the server." });
    } finally {
      setPendingId(null);
    }
  }

  const total = today.habits.length;
  return (
    <section aria-labelledby="today-heading" className="card">
      <div className="flex items-baseline justify-between">
        <h2 id="today-heading" className="text-lg font-bold">
          Today
        </h2>
        <p aria-live="polite" className="text-sm text-slate-300">
          <span className="text-2xl font-black text-lime-300">{today.points}</span> / {total} pts
        </p>
      </div>
      <p className="text-xs text-slate-400">{today.date}</p>

      <ul className="mt-4 space-y-2">
        {today.habits.map((h) => (
          <li key={h.habit_id}>
            <button
              type="button"
              role="checkbox"
              aria-checked={h.completed}
              disabled={pendingId === h.habit_id}
              onClick={() => apply(h.habit_id, !h.completed)}
              className={`habit-row ${h.completed ? "habit-row-done" : ""}`}
            >
              <span className="habit-box" aria-hidden>
                {h.completed ? "✓" : ""}
              </span>
              <span className="flex-1 text-left">{h.label}</span>
              <span className="text-xs text-slate-400">{h.completed ? "Tap to undo" : "+1"}</span>
            </button>
          </li>
        ))}
      </ul>

      {failure && (
        <div role="alert" className="mt-3 flex items-center justify-between gap-3 rounded-lg bg-red-950/60 p-3 text-sm text-red-200">
          <span>{failure.message}</span>
          <button type="button" onClick={() => apply(failure.habitId, failure.completed)} className="btn-secondary shrink-0">
            Retry
          </button>
        </div>
      )}
    </section>
  );
}
