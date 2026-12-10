"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { friendlyError } from "@/lib/result";
import { submitCheckin, undoCheckin } from "./actions";
import { prepareProof, ProofError, proofFormData } from "./photo";
import type { DayHabit, DayState, TodayState } from "./types";
import { usePhotoPicker } from "./usePhotoPicker";

const STATUS_HINT: Record<string, string> = {
  clear: "Tap to undo",
  challenged: "Under review",
  appealing: "Appeal under review",
  upheld: "Upheld",
  rejected: "Rejected",
};

export function TodayChecklist({ leagueId, initial }: { leagueId: string; initial: TodayState }) {
  const router = useRouter();
  const picker = usePhotoPicker();
  const [today, setToday] = useState(initial);
  const [busy, setBusy] = useState<{ habitId: string; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function upload(habit: DayHabit, file: File) {
    setError(null);
    setNotice(null);
    setBusy({ habitId: habit.habit_id, label: "Checking photo…" });
    try {
      const proof = await prepareProof(file);
      setBusy({ habitId: habit.habit_id, label: "Uploading…" });
      const res = await submitCheckin(proofFormData(proof, { league_id: leagueId, habit_id: habit.habit_id }));
      if (!res.ok) return setError(res.error);
      setToday(res.data);
      const landedToday = res.data.habits.find((h) => h.habit_id === habit.habit_id)?.completed;
      const wasDone = today.habits.find((h) => h.habit_id === habit.habit_id)?.completed;
      if (!landedToday && !wasDone && res.data.grace) {
        setNotice(`Counted for yesterday (${res.data.grace.date}), the day the photo was taken.`);
      }
      router.refresh();
    } catch (e) {
      setError(friendlyError(e instanceof ProofError ? e.message : "upload_failed"));
    } finally {
      setBusy(null);
    }
  }

  async function undo(habit: DayHabit, date: string) {
    if (!confirm(`Remove your "${habit.label}" check-in and its photo?`)) return;
    setError(null);
    setNotice(null);
    setBusy({ habitId: habit.habit_id, label: "Removing…" });
    try {
      const res = await undoCheckin(leagueId, habit.habit_id, date);
      if (!res.ok) return setError(res.error);
      setToday(res.data);
      router.refresh();
    } catch {
      setError("Couldn't reach the server.");
    } finally {
      setBusy(null);
    }
  }

  function onTap(habit: DayHabit, day: DayState) {
    if (busy) return;
    if (!habit.completed) picker.pick((file) => upload(habit, file));
    else if (habit.status === "clear") undo(habit, day.date);
  }

  const list = (day: DayState) => (
    <ul className="mt-4 space-y-2">
      {day.habits.map((h) => {
        const done = h.completed && h.counts;
        const flagged = h.completed && !h.counts;
        const isBusy = busy?.habitId === h.habit_id;
        return (
          <li key={h.habit_id}>
            <button
              type="button"
              role="checkbox"
              aria-checked={h.completed}
              disabled={isBusy || (h.completed && h.status !== "clear")}
              onClick={() => onTap(h, day)}
              className={`habit-row ${done ? "habit-row-done" : ""} ${flagged ? "habit-row-flagged" : ""}`}
            >
              <span className="habit-box" aria-hidden>
                {done ? "✓" : flagged ? "✕" : ""}
              </span>
              <span className="flex-1 text-left">{h.label}</span>
              <span className="text-xs text-slate-400">
                {isBusy ? busy.label : h.completed ? STATUS_HINT[h.status ?? "clear"] : "📷 +1"}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );

  return (
    <section aria-labelledby="today-heading" className="card">
      {picker.input}
      <div className="flex items-baseline justify-between">
        <h2 id="today-heading" className="text-lg font-bold">
          Today
        </h2>
        <p aria-live="polite" className="text-sm text-slate-300">
          <span className="text-2xl font-black text-lime-300">{today.points}</span> / {today.habits.length} pts
        </p>
      </div>
      <p className="text-xs text-slate-400">{today.date} · tap a habit and add a photo taken today</p>
      {list(today)}

      {today.grace && (
        <div className="mt-5 border-t border-white/10 pt-4">
          <div className="flex items-baseline justify-between">
            <h3 className="text-sm font-bold">Yesterday</h3>
            <p className="text-xs text-slate-400">
              {today.grace.date} · open until 2:00 am · {today.grace.points} pts
            </p>
          </div>
          {list(today.grace)}
        </div>
      )}

      {notice && (
        <p role="status" className="mt-3 text-sm text-lime-300">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 rounded-lg bg-red-950/60 p-3 text-sm text-red-200">
          {error}
        </p>
      )}
    </section>
  );
}
