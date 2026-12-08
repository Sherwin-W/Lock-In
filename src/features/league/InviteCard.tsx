"use client";

import { useState } from "react";
import { rotateInvite } from "./actions";

export function InviteCard({
  leagueId,
  origin,
  initialToken,
}: {
  leagueId: string;
  origin: string;
  initialToken: string | null;
}) {
  const [token, setToken] = useState(initialToken);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const link = token ? `${origin}/invite/${token}` : null;

  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setMessage("Link copied.");
    } catch {
      setMessage("Couldn't copy automatically — select the link and copy it.");
    }
  }

  async function reset() {
    if (!confirm("Reset the invite link? The old link will stop working for new members.")) return;
    setBusy(true);
    const res = await rotateInvite(leagueId);
    setBusy(false);
    if (res.ok) {
      setToken(res.data);
      setMessage("New link created. The old one is revoked.");
    } else {
      setMessage(res.error);
    }
  }

  return (
    <section aria-labelledby="invite-heading" className="card">
      <h2 id="invite-heading" className="text-sm font-semibold uppercase tracking-wide text-slate-300">
        Invite friends
      </h2>
      {link ? (
        <div className="mt-3 flex gap-2">
          <input readOnly value={link} aria-label="Invite link" onFocus={(e) => e.currentTarget.select()} className="field text-xs" />
          <button type="button" onClick={copy} className="btn-primary shrink-0">
            Copy
          </button>
        </div>
      ) : (
        <p className="mt-2 text-sm text-slate-300">No active invite link.</p>
      )}
      <div className="mt-3 flex items-center justify-between gap-3">
        <p role="status" className="text-xs text-slate-300">
          {message}
        </p>
        <button type="button" onClick={reset} disabled={busy} className="text-xs text-slate-400 underline-offset-4 hover:underline">
          {link ? "Reset link" : "Create link"}
        </button>
      </div>
    </section>
  );
}
