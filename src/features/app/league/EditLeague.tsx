"use client";

import { useState } from "react";
import type { DayHabit } from "@/features/checkin/types";
import { editLeague } from "../actions";
import { AppIcon } from "../ui";
import { TaskBankPicker } from "@/features/league/TaskBankPicker";

type Edit = Parameters<typeof editLeague>[1];

/** Host-only: rename the league, and add, rename or retire habits. */
export function EditLeague({ leagueId, leagueName, habits }: { leagueId: string; leagueName: string; habits: DayHabit[] }) {
  const [name, setName] = useState(leagueName);
  const [editing, setEditing] = useState<{ id: string; label: string } | null>(null);
  const [retiring, setRetiring] = useState<string | null>(null);
  const [adding, setAdding] = useState("");
  const [browsing, setBrowsing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ text: string; bad: boolean } | null>(null);

  async function run(edit: Edit, done: string, after?: () => void) {
    setBusy(true); setStatus(null);
    try {
      const res = await editLeague(leagueId, edit);
      if (!res.ok) return setStatus({ text: res.error, bad: true });
      // The action revalidates the page, so fresh habits arrive with its response.
      after?.(); setStatus({ text: done, bad: false });
    } catch { setStatus({ text: "Couldn't connect. Please try again.", bad: true }); } finally { setBusy(false); }
  }

  return <section className="manage-card">
    <h3><AppIcon name="edit" size={18} /> Edit league</h3>
    <form className="flex gap-2 mt-2 items-end" onSubmit={(e) => { e.preventDefault(); void run({ kind: "rename_league", name }, "League renamed."); }}>
      <label className="min-w-0 flex-1"><span className="label">League name</span>
        <input className="field" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></label>
      <button type="submit" className="pill-btn accent" disabled={busy || !name.trim() || name.trim() === leagueName}>Save</button>
    </form>

    <h4 className="sheet-sub mt-4">Habits <span className="muted-2">{habits.length}/5</span></h4>
    <ul className="edit-habits">{habits.map((h) => <li key={h.habit_id}>
      {editing?.id === h.habit_id
        ? <form className="flex gap-2 items-center w-full" onSubmit={(e) => {
            e.preventDefault(); void run({ kind: "rename", habitId: h.habit_id, label: editing.label }, "Habit renamed.", () => setEditing(null));
          }}>
          <input className="field min-w-0 flex-1" value={editing.label} maxLength={40} autoFocus aria-label={`New name for ${h.label}`}
            onChange={(e) => setEditing({ id: h.habit_id, label: e.target.value })} />
          <button type="submit" className="pill-btn accent" disabled={busy || !editing.label.trim()}>Save</button>
          <button type="button" className="pill-btn" onClick={() => setEditing(null)}>Cancel</button>
        </form>
        : retiring === h.habit_id
          ? <div className="confirm-box w-full">
            <p className="small">Remove <strong>{h.label}</strong> from everyone&apos;s daily list? Check-ins already made keep their points.</p>
            <div className="flex gap-2 mt-2">
              <button type="button" className="btn-ghost danger flex-1" disabled={busy}
                onClick={() => run({ kind: "retire", habitId: h.habit_id }, `${h.label} removed.`, () => setRetiring(null))}>Remove habit</button>
              <button type="button" className="btn-ghost flex-1" onClick={() => setRetiring(null)}>Keep it</button>
            </div>
          </div>
          : <>
            <span className="min-w-0 flex-1 truncate">{h.label}</span>
            <button type="button" className="icon-btn small" aria-label={`Rename ${h.label}`} onClick={() => { setRetiring(null); setEditing({ id: h.habit_id, label: h.label }); }}><AppIcon name="edit" size={16} /></button>
            <button type="button" className="icon-btn small" aria-label={`Remove ${h.label}`} disabled={habits.length <= 1}
              onClick={() => { setEditing(null); setRetiring(h.habit_id); }}><AppIcon name="trash" size={16} /></button>
          </>}
    </li>)}</ul>
    {habits.length < 5
      ? <form className="flex gap-2 mt-2" onSubmit={(e) => { e.preventDefault(); void run({ kind: "add", label: adding }, "Habit added.", () => setAdding("")); }}>
        <input className="field min-w-0 flex-1" value={adding} maxLength={40} placeholder="Add a habit, like Stretch" aria-label="New habit"
          onChange={(e) => setAdding(e.target.value)} />
        <button type="submit" className="pill-btn accent" disabled={busy || !adding.trim()}><AppIcon name="plus" size={16} />Add</button>
      </form>
      : <p className="small muted-2 mt-2">Leagues can have up to 5 habits. Remove one to add another.</p>}
    <button type="button" className="text-btn mt-2" onClick={() => setBrowsing(true)}><AppIcon name="plus" size={16} /> Browse habit ideas</button>
    <TaskBankPicker open={browsing} onClose={() => setBrowsing(false)} max={5} chosen={habits.map((h) => h.label)} title="Add from ideas"
      onToggle={(label) => {
        const existing = habits.find((h) => h.label.toLowerCase() === label.toLowerCase());
        if (existing) { setBrowsing(false); setRetiring(existing.habit_id); return; }
        if (!busy) void run({ kind: "add", label }, `${label} added.`);
      }} />
    {status && <p className={`small mt-2 ${status.bad ? "form-error" : "muted-2"}`} role={status.bad ? "alert" : "status"}>{status.text}</p>}
  </section>;
}
