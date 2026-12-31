"use client";

import { BusyButton } from "@/components/BusyButton";
import { useState } from "react";
import { rotateInvite } from "./actions";
import { Icon } from "@/components/Icon";

export function InviteCard({ leagueId, origin, initialToken }: { leagueId: string; origin: string; initialToken: string | null }) {
  const [token, setToken] = useState(initialToken);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const link = token ? `${origin}/invite/${token}` : null;
  async function copy() {
    if (!link) return;
    try { await navigator.clipboard.writeText(link); setMessage("Link copied. Send it to your person."); }
    catch { setMessage("Select the invite link below to copy it manually."); }
  }
  async function share() {
    if (!link) return;
    if (!navigator.share) return copy();
    try { await navigator.share({ title: "Join my Habit League", text: "A little better, together. Join my weekly habit league!", url: link }); setMessage("Invite shared. They can join with this link."); }
    catch (error) { if (!(error instanceof Error && error.name === "AbortError")) await copy(); }
  }
  async function reset() {
    setBusy(true); setMessage(null);
    try {
      const response = await rotateInvite(leagueId);
      if (response.ok) { setToken(response.data); setMessage("New link created. The old one is revoked."); setConfirmReset(false); }
      else setMessage(response.error);
    } catch { setMessage("Couldn’t reset the link. Please try again."); }
    finally { setBusy(false); }
  }
  return <section aria-labelledby="invite-heading" className="card invite-card" id="invite-friends">
    <p className="eyebrow mb-3">Better with your person</p><h2 id="invite-heading">Make room for a friend.</h2>
    <p className="muted small mt-3">One link. A shared set of habits. A little friendly motivation, every day.</p>
    {link && <>
      <div className="invite-actions"><button onClick={share} className="btn-primary"><Icon name="share" size={16} />Invite a friend</button><button onClick={copy} className="btn-secondary">Copy link</button></div>
      <div className="invite-url"><input readOnly value={link} aria-label="Invite link" onFocus={(e) => e.currentTarget.select()} className="field" /></div>
    </>}
    <div className="invite-footer"><p role="status" className="muted">{message ?? "Only people with your link can join."}</p><button type="button" onClick={() => link ? setConfirmReset(true) : reset()} disabled={busy} className="text-button shrink-0">{link ? "Reset link" : "Create link"}</button></div>
    {confirmReset && <div className="mt-3 rounded-xl bg-[#f4edf8] p-4"><p className="small">Reset this invite? The old link will stop working for new friends. Current members stay in your league.</p><div className="flex gap-2 mt-3"><BusyButton busy={busy} label="Resetting…" onClick={reset} disabled={busy} className="btn-primary">Reset invite</BusyButton><button onClick={() => setConfirmReset(false)} disabled={busy} className="btn-secondary">Keep link</button></div></div>}
  </section>;
}
