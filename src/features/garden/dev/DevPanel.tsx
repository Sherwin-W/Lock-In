"use client";

import { useState, useTransition } from "react";
import { PILLARS, type PillarId } from "@/features/app/stats/pillars";
import { AppIcon } from "@/features/app/ui";
import { startLocalDemo } from "@/lib/local/demo-actions";
import { gardenDev, type GardenDevOp } from "@/lib/local/garden-dev";

const STATS = ["food", "water", "energy", "happiness"] as const;

/** Testing controls for the local demo. Not part of production builds. */
export function DevPanel({ selected, onChanged }: { selected: PillarId | null; onChanged: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<PillarId>("body");
  const [values, setValues] = useState({ food: 50, water: 50, energy: 50, happiness: 50 });
  const [message, setMessage] = useState("");
  const [busy, run] = useTransition();
  const pet = selected ?? choice;
  const go = (op: GardenDevOp, said: string) => run(async () => {
    const r = await gardenDev(op);
    setMessage(r.ok ? said : r.error ?? "That didn't work.");
    if (r.ok) await onChanged();
  });
  const me = typeof document !== "undefined" && document.querySelector(".demo-switch strong")?.textContent === "Sam" ? "sam" : "alex";
  const other = me === "alex" ? "sam" : "alex";
  return <div className="gd">
    <button type="button" className="g-round" aria-expanded={open} aria-label="Garden testing controls" onClick={() => setOpen(!open)}><AppIcon name="gear" size={20} /></button>
    {open && <section className="gd-panel" aria-label="Garden testing">
      <p className="gd-tag">Local demo only · viewing as {me === "alex" ? "Alex" : "Sam"}</p>
      <form action={startLocalDemo}><input type="hidden" name="garden" value="open" /><button name="persona" value={other}>Switch to {other === "sam" ? "Sam" : "Alex"}</button></form>
      <div className="gd-row" role="group" aria-label="Pet">{PILLARS.map((p) => <button key={p.id} type="button" aria-pressed={pet === p.id} disabled={!!selected && pet !== p.id} onClick={() => setChoice(p.id)}>{p.name}</button>)}</div>
      <p className="gd-label">Form</p>
      <div className="gd-row">{["Egg", "2", "3", "4", "5"].map((t, i) => <button key={t} type="button" disabled={busy} aria-label={i ? `Set form ${t}` : "Set egg"} onClick={() => go({ op: "stage", pet, stage: i }, "Form changed.")}>{t}</button>)}
        <button type="button" disabled={busy} onClick={() => go({ op: "grow", pet }, "Growing…")}>Hatch / evolve</button></div>
      <p className="gd-label">Needs</p>
      {STATS.map((s) => <label key={s} className="gd-slide"><span>{s}</span><input type="range" min="0" max="100" value={values[s]} onChange={(e) => setValues({ ...values, [s]: Number(e.target.value) })} /><b>{values[s]}</b></label>)}
      <div className="gd-row"><button type="button" disabled={busy} onClick={() => go({ op: "set", pet, values }, "Needs set.")}>Apply needs</button>
        <button type="button" disabled={busy} onClick={() => go({ op: "sleep", pet }, "Fast asleep.")}>Put to sleep</button></div>
      <p className="gd-label">Time, for all six</p>
      <div className="gd-row">{([[1, "1 hour"], [8, "8 hours"], [24, "1 day"], [120, "5 days away"]] as const).map(([h, t]) => <button key={h} type="button" disabled={busy} onClick={() => go({ op: "pass", hours: h }, `${t} later…`)}>+{t}</button>)}</div>
      <div className="gd-row"><button type="button" disabled={busy} onClick={() => go({ op: "intro" }, "Introduction is back.")}>Show intro</button>
        <button type="button" disabled={busy} onClick={() => go({ op: "reset" }, "Garden reset.")}>Reset garden</button></div>
      <p className="gd-said" role="status">{busy ? "Working…" : message}</p>
    </section>}
  </div>;
}
