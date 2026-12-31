"use client";

import { BusyButton } from "@/components/BusyButton";
import { useState } from "react";
import { Avatar } from "@/features/avatar/Avatar";
import { Icon } from "@/components/Icon";
import { makePlan, respondToPlan, cancelPlan } from "./social-actions";
import type { SocialState } from "./types";
import type { ActionResult } from "@/lib/result";
import type { TodayState } from "@/features/checkin/types";

export type SocialAction = (key: string, work: () => Promise<ActionResult<SocialState>>) => Promise<void>;
export function PlanCard({ leagueId, today, timeZone, social, pending, onAction }: {
  leagueId: string; today: TodayState; timeZone: string; social: SocialState; pending: boolean; onAction: SocialAction;
}) {
  const [confirmCancel, setConfirmCancel] = useState(false);
  const plan = social.plan;
  const joined = plan?.participants.some((p) => p.is_me);
  const formatted = plan ? new Date(plan.starts_at).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone }) : null;
  return <div className="plan-section">
    {plan ? <>
      <p className="eyebrow mb-2">Your next thing, together</p><h3>{plan.label}</h3>
      <p className="small font-semibold mt-2">{formatted}</p><p className="muted text-[11px] mt-1">{timeZone.replaceAll("_", " ")}</p>
      {plan.participants.length > 0 && <span className="ladder-who mt-3">{plan.participants.map((p) => <Avatar key={p.user_id} name={p.display_name} seed={p.user_id} size={32} />)}</span>}
      <p className="small muted mt-3">{plan.participants.length ? `${plan.participants.map((p) => p.is_me ? "You" : p.display_name).join(" & ")} ${plan.participants.length === 1 && !plan.participants[0].is_me ? "is" : "are"} in.` : "A spot is open for you."}</p>
      <div className="flex flex-wrap items-center gap-3 mt-3"><button className={joined ? "btn-secondary" : "btn-primary"} disabled={pending} onClick={() => onAction("plan", () => respondToPlan(plan.id, !joined))}>{joined ? "Can’t make it" : "I’m in"}</button>{plan.is_creator && <button className="text-button" disabled={pending} onClick={() => setConfirmCancel(true)}>Cancel plan</button>}</div>
      {confirmCancel && <div className="mt-3"><p className="small">Cancel this plan for everyone?</p><div className="flex gap-3 mt-2"><button className="btn-secondary" disabled={pending} onClick={async () => { await onAction("plan", () => cancelPlan(plan.id)); setConfirmCancel(false); }}>Yes, cancel plan</button><button className="text-button" onClick={() => setConfirmCancel(false)}>Keep plan</button></div></div>}
      <p className="muted text-[11px] mt-3">Agree on a place in your usual chat. Check in above after you actually do it. No reminders are sent.</p>
    </> : <details>
      <summary className="text-button flex items-center gap-2"><Icon name="clock" size={16} />Make a plan together <span className="ml-auto">＋</span></summary>
      <p className="small muted mt-2">Pick a habit and a time in the next 7 days. Your friend can opt in right here.</p>
      <form className="space-y-3 mt-4" onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        void onAction("plan", () => makePlan(leagueId, String(form.get("habit")), String(form.get("when"))));
      }}>
        <label className="block"><span className="label">What will you do?</span><select name="habit" className="field">{today.habits.map((habit) => <option key={habit.habit_id} value={habit.habit_id}>{habit.label}</option>)}</select></label>
        <label className="block"><span className="label">When? ({timeZone.replaceAll("_", " ")})</span><input type="datetime-local" name="when" required min={`${today.date}T00:00`} className="field" /></label>
        <BusyButton busy={pending} label="Saving…" type="submit" className="btn-primary w-full" disabled={pending}>Set our plan</BusyButton>
      </form>
    </details>}
  </div>;
}
