"use client";

import { BusyButton } from "@/components/BusyButton";
import { useActionState, useEffect, useMemo, useState } from "react";
import { createLeague, type FormState } from "./actions";
import { HABIT_PRESETS, MAX_HABITS } from "./presets";
import { TaskBankPicker } from "./TaskBankPicker";

export function CreateLeagueForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(createLeague, {});
  const [timeZone, setTimeZone] = useState("UTC");
  const [selected, setSelected] = useState<string[]>([HABIT_PRESETS[0]]);
  const [custom, setCustom] = useState("");
  const [browsing, setBrowsing] = useState(false);

  const zones = useMemo(() => {
    const list = Intl.supportedValuesOf("timeZone");
    return list.includes("UTC") ? list : ["UTC", ...list];
  }, []);

  useEffect(() => {
    setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  }, []);

  const options = [...HABIT_PRESETS, ...selected.filter((h) => !(HABIT_PRESETS as readonly string[]).includes(h))];
  const full = selected.length >= MAX_HABITS;

  function toggle(habit: string) {
    setSelected((cur) => {
      const found = cur.find((h) => h.toLowerCase() === habit.toLowerCase());
      if (found) return cur.filter((h) => h !== found);
      return cur.length >= MAX_HABITS ? cur : [...cur, habit];
    });
  }
  function addCustom() {
    const label = custom.trim();
    if (!label || full || selected.some((h) => h.toLowerCase() === label.toLowerCase())) return;
    setSelected((cur) => [...cur, label.slice(0, 40)]);
    setCustom("");
  }

  return (
    <form action={action} className="space-y-5">
      <label className="block">
        <span className="label">League name</span>
        <input name="name" required maxLength={60} placeholder="Sunday Grind" className="field" />
      </label>
      <label className="block">
        <span className="label">Time zone</span>
        <select name="time_zone" value={timeZone} onChange={(e) => setTimeZone(e.target.value)} className="field">
          {zones.map((z) => (
            <option key={z} value={z}>
              {z}
            </option>
          ))}
        </select>
        <span className="mt-1 block text-xs text-[#6d6279]">
          Days and the Monday–Sunday week follow this zone.
        </span>
      </label>

      <fieldset>
        <legend className="label">
          Daily habits <span className="text-[#6d6279]">({selected.length}/{MAX_HABITS}, the host can change them later)</span>
        </legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {options.map((habit) => {
            const on = selected.includes(habit);
            return (
              <label
                key={habit}
                className={`chip ${on ? "chip-on" : ""} ${!on && full ? "opacity-40" : ""}`}
              >
                <input
                  type="checkbox"
                  name="habits"
                  value={habit}
                  checked={on}
                  disabled={!on && full}
                  onChange={() => toggle(habit)}
                  className="sr-only"
                />
                {habit}
              </label>
            );
          })}
        </div>
        <button type="button" className="btn-secondary bank-open mt-3" onClick={() => setBrowsing(true)}>
          Browse 120 habit ideas
        </button>
        <TaskBankPicker open={browsing} onClose={() => setBrowsing(false)} chosen={selected} max={MAX_HABITS} onToggle={toggle} />
        <div className="mt-3 flex gap-2">
          <input
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addCustom();
              }
            }}
            maxLength={40}
            placeholder="Custom habit"
            aria-label="Custom habit"
            disabled={full}
            className="field"
          />
          <button type="button" onClick={addCustom} disabled={full || !custom.trim()} className="btn-secondary shrink-0">
            Add
          </button>
        </div>
      </fieldset>

      {state.error && (
        <p role="alert" className="form-error">
          {state.error}
        </p>
      )}
      <BusyButton busy={pending} label="Creating…" type="submit" disabled={pending || selected.length === 0} className="btn-primary w-full">
        Create league
      </BusyButton>
    </form>
  );
}
