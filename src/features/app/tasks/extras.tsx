"use client";

import { BusyButton } from "@/components/BusyButton";
import { useState } from "react";
import { AppIcon, useDeviceState } from "../ui";

/** Optional short caption on your own check-in, shown with the photo on Wins. */
export function CaptionField({ initial, onSave }: { initial: string | null; onSave: (caption: string) => Promise<boolean> }) {
  const [value, setValue] = useState(initial ?? "");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [base, setBase] = useState(initial ?? "");
  const changed = value.trim() !== base;
  return <form className="caption-form" onSubmit={async (e) => {
    e.preventDefault(); setBusy(true); setSaved(false);
    try { const ok = await onSave(value); setSaved(ok); if (ok) setBase(value.trim()); } finally { setBusy(false); }
  }}>
    <label className="min-w-0 flex-1"><span className="label">Caption <span className="muted-2">(optional)</span></span>
      <input className="field" value={value} maxLength={80} placeholder="5k in 24 min, new PR" onChange={(e) => { setValue(e.target.value); setSaved(false); }} /></label>
    <BusyButton busy={busy} label="Saving…" type="submit" className="pill-btn accent" disabled={busy || !changed}>Save</BusyButton>
    <span className="sr-only" role="status">{saved ? "Caption saved" : ""}</span>
    {saved && <span className="caption-saved" aria-hidden><AppIcon name="check" size={16} /></span>}
  </form>;
}

/** Take today off without breaking your streak: two rest days a week. */
export function RestDayCard({ restToday, restLeft, anyDone, busy, onRest }: {
  restToday: boolean; restLeft: number; anyDone: boolean; busy: boolean; onRest: (rest: boolean) => void;
}) {
  if (restToday) return <div className="rest-card on" role="status">
    <span className="rest-icon"><AppIcon name="moon" size={20} filled /></span>
    <span className="min-w-0 flex-1"><strong>Rest day</strong><small>Your streak is safe today. Check in anyway if you feel like it.</small></span>
    <button type="button" className="pill-btn" disabled={busy} onClick={() => onRest(false)}>Undo</button>
  </div>;
  if (anyDone) return null;
  return <div className="rest-card">
    <span className="rest-icon"><AppIcon name="moon" size={20} /></span>
    <span className="min-w-0 flex-1"><strong>Need a day off?</strong>
      <small>{restLeft > 0 ? `A rest day keeps your streak alive. ${restLeft} left this week.` : "You've used both rest days this week."}</small></span>
    <button type="button" className="pill-btn" disabled={busy || restLeft <= 0} onClick={() => onRest(true)}>Rest today</button>
  </div>;
}

const TIPS = [
  { icon: "camera", title: "Check in with a photo or video", text: "Tap a habit below and add a photo or a short video. Each one is 20 LP, and your league sees it on the League page." },
  { icon: "league", title: "Lock in together", text: "Your league's rank, chat and everyone's photos are in League. Give friends a 👍 or an emoji when they show up." },
  { icon: "stats", title: "Grow your hexagon", text: "Stats shows six pillars that grow as you check in. Tap a pillar's name to see what counts." },
] as const;

/** Three short tips the first time someone opens the app. Not a modal: it never blocks anything. */
export function FirstRunTour() {
  const [done, setDone] = useDeviceState("hl-tour-done", false);
  const [step, setStep] = useState(0);
  if (done) return null;
  const tip = TIPS[step];
  const last = step === TIPS.length - 1;
  return <section className="tour-card" aria-labelledby="tour-title">
    <span className="tour-icon"><AppIcon name={tip.icon} size={22} /></span>
    <div className="min-w-0 flex-1">
      <p className="tour-step">Tip {step + 1} of {TIPS.length}</p>
      <h2 id="tour-title" className="tour-title">{tip.title}</h2>
      <p className="small">{tip.text}</p>
      <div className="flex gap-2 mt-2">
        <button type="button" className="pill-btn accent" onClick={() => last ? setDone(true) : setStep(step + 1)}>{last ? "Got it" : "Next"}</button>
        {!last && <button type="button" className="text-btn" onClick={() => setDone(true)}>Skip tips</button>}
      </div>
    </div>
  </section>;
}
