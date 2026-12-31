"use client";

import { useEffect, useState } from "react";
import { PILLAR_BY_ID } from "@/features/app/stats/pillars";
import { AppIcon, Sheet } from "@/features/app/ui";
import { getTaskBank, type BankCategory, type BankTask } from "./bank";

const CATEGORIES: { id: BankCategory; label: string; hint: string }[] = [
  { id: "body", label: "Body", hint: "Moving and eating well" },
  { id: "mind", label: "Mind", hint: "Reading, learning, reflecting" },
  { id: "rest", label: "Rest", hint: "Sleep, calm and a tidy space" },
  { id: "craft", label: "Craft", hint: "Making and practising" },
  { id: "heart", label: "Heart", hint: "Being there for people" },
  { id: "together", label: "Together", hint: "For the whole league to do as a group" },
];

let cache: BankTask[] | null = null;

/**
 * Browse the task bank by category or search it. `chosen` are labels already
 * picked (matched ignoring case); tapping toggles. At `max`, only removing works.
 */
export function TaskBankPicker({ open, onClose, chosen, max, onToggle, title = "Habit ideas" }: {
  open: boolean; onClose: () => void; chosen: string[]; max: number; onToggle: (label: string) => void; title?: string;
}) {
  const [bank, setBank] = useState<BankTask[] | null>(cache);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<BankCategory>("body");
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open || cache) return;
    let live = true;
    void getTaskBank().then((r) => {
      if (!live) return;
      if (r.ok) { cache = r.data; setBank(r.data); } else setError(r.error);
    }).catch(() => { if (live) setError("Couldn't load ideas. Check your connection."); });
    return () => { live = false; };
  }, [open]);

  const has = new Set(chosen.map((c) => c.toLowerCase()));
  const full = chosen.length >= max;
  const q = query.trim().toLowerCase();
  const shown = (bank ?? []).filter((t) => q ? t.label.toLowerCase().includes(q) : t.category === category);
  const cat = CATEGORIES.find((c) => c.id === category)!;

  return <Sheet open={open} onClose={onClose} title={title} tall>
    <input className="field" type="search" value={query} onChange={(e) => setQuery(e.target.value)}
      placeholder="Search 120 ideas" aria-label="Search habit ideas" />
    {!q && <div className="bank-cats" role="tablist" aria-label="Categories">
      {CATEGORIES.map((c) => {
        const color = PILLAR_BY_ID[c.id === "together" ? "heart" : c.id];
        return <button key={c.id} type="button" role="tab" aria-selected={category === c.id} onClick={() => setCategory(c.id)}
          className="bank-cat" style={{ ["--cat" as string]: color.color, ["--cat-light" as string]: color.light, ["--cat-deep" as string]: color.deep }}>
          {c.id === "together" ? <AppIcon name="league" size={14} /> : <span className="bank-dot" aria-hidden />}{c.label}
        </button>;
      })}
    </div>}
    <p className="small muted-2 mt-2" aria-live="polite">
      {q ? `${shown.length} ${shown.length === 1 ? "match" : "matches"}` : cat.hint}
      {" · "}{chosen.length}/{max} habits{full ? " (full)" : ""}
    </p>
    {error && <p className="form-error mt-2" role="alert">{error}</p>}
    {!bank && !error
      ? <div className="bank-list" aria-busy="true" aria-label="Loading ideas">{[0, 1, 2, 3, 4, 5].map((i) => <span key={i} className="skeleton bank-skel" aria-hidden />)}</div>
      : <ul className="bank-list">{shown.map((t) => {
        const on = has.has(t.label.toLowerCase());
        const p = PILLAR_BY_ID[t.pillar];
        return <li key={t.label}>
          <button type="button" className="bank-item" aria-pressed={on} disabled={!on && full} onClick={() => onToggle(t.label)}
            style={{ ["--cat" as string]: p.color, ["--cat-light" as string]: p.light, ["--cat-deep" as string]: p.deep }}>
            <span className="bank-check" aria-hidden>{on ? <AppIcon name="check" size={14} /> : <AppIcon name="plus" size={14} />}</span>
            <span className="min-w-0 flex-1 text-left">{t.label}</span>
            <small className="bank-pillar">{p.name}</small>
          </button>
        </li>;
      })}</ul>}
    <button type="button" className="btn-solid w-full mt-4" onClick={onClose}>Done</button>
  </Sheet>;
}
