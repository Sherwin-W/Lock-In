"use client";

import { BusyButton } from "@/components/BusyButton";
import { useEffect, useState } from "react";
import { getReminders, saveReminders, type ReminderSettings } from "@/features/reminders/actions";
import { setMessagePush } from "@/features/messages/actions";
import { currentSubscription, pushSupport, subscribe, type PushSupport } from "@/features/reminders/push";
import { AppIcon } from "../ui";

const SUPPORT_TEXT: Record<Exclude<PushSupport, "ok">, string> = {
  "ios-browser": "On iPhone, reminders work in the installed app. In Safari tap Share, then Add to Home Screen, open Lock In from there and come back here.",
  unsupported: "This browser can't show reminders. Try Chrome, Edge, Firefox or the installed app.",
  "not-configured": "Reminders aren't switched on for this app yet.",
  denied: "Notifications are blocked for Lock In. Allow them in your browser or phone settings, then come back.",
};

/** Daily reminder time and the 1 am "last call", saved for this device. */
export function RemindersSettings({ onSaved }: { onSaved: (summary: string) => void }) {
  const [support, setSupport] = useState<PushSupport | null>(null);
  const [daily, setDaily] = useState(false);
  const [time, setTime] = useState("19:00");
  const [lastCall, setLastCall] = useState(false);
  const [msgs, setMsgs] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ text: string; bad: boolean } | null>(null);

  useEffect(() => {
    const s = pushSupport();
    setSupport(s);
    if (s !== "ok") return;
    void currentSubscription().then(async (sub) => {
      if (!sub) return;
      const r = await getReminders(sub.endpoint);
      if (r.ok && r.data) {
        setDaily(!!r.data.remind_at); if (r.data.remind_at) setTime(r.data.remind_at); setLastCall(r.data.last_call); setMsgs(!!r.data.messages);
      }
    }).catch(() => {});
  }, []);

  async function save() {
    setBusy(true); setStatus(null);
    const settings: ReminderSettings = { remind_at: daily ? time : null, last_call: lastCall };
    try {
      const sub = daily || lastCall || msgs ? await subscribe() : await currentSubscription().then((s) => s && { endpoint: s.endpoint, p256dh: s.toJSON().keys?.p256dh ?? "", auth: s.toJSON().keys?.auth ?? "" });
      if (!sub) { setStatus({ text: "Reminders are off.", bad: false }); onSaved("Off"); return; }
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const res = await saveReminders(sub, tz, settings);
      if (!res.ok) return setStatus({ text: res.error, bad: true });
      const m = await setMessagePush(sub, tz, msgs);
      if (!m.ok) return setStatus({ text: m.error, bad: true });
      const summary = describe({ ...settings, messages: msgs });
      setStatus({ text: summary === "Off" ? "Reminders are off." : `Saved. ${summary}.`, bad: false }); onSaved(summary);
    } catch (e) {
      if (e instanceof Error && e.message === "denied") { setSupport("denied"); return; }
      setStatus({ text: "Couldn't turn reminders on. Please try again.", bad: true });
    } finally { setBusy(false); }
  }

  if (support === null) return <p className="small muted-2" role="status">Checking this device…</p>;
  if (support !== "ok") return <div className="advise small"><AppIcon name="info" size={16} /><span>{SUPPORT_TEXT[support]}</span></div>;
  return <div>
    <p className="small muted-2">Reminders are for this device only.</p>
    <div className="setting-row mt-3">
      <span className="setting-icon"><AppIcon name="bell" size={18} /></span>
      <label htmlFor="rem-daily" className="min-w-0 flex-1">Daily reminder
        <small className="block muted-2">Only if you haven&apos;t checked in or rested yet that day.</small></label>
      <button id="rem-daily" type="button" role="switch" aria-checked={daily} className="switch" onClick={() => setDaily(!daily)}><span /></button>
    </div>
    {daily && <label className="block mt-2"><span className="label">Remind me at</span>
      <input type="time" className="field" value={time} step={900} onChange={(e) => setTime(e.target.value)} /></label>}
    <div className="setting-row mt-3">
      <span className="setting-icon"><AppIcon name="moon" size={18} /></span>
      <label htmlFor="rem-last" className="min-w-0 flex-1">Last call before 2 am
        <small className="block muted-2">A nudge around 1 am if yesterday is still empty.</small></label>
      <button id="rem-last" type="button" role="switch" aria-checked={lastCall} className="switch" onClick={() => setLastCall(!lastCall)}><span /></button>
    </div>
    <div className="setting-row mt-3">
      <span className="setting-icon"><AppIcon name="friends" size={18} /></span>
      <label htmlFor="rem-msgs" className="min-w-0 flex-1">New messages
        <small className="block muted-2">League chats and direct messages, except from people you blocked.</small></label>
      <button id="rem-msgs" type="button" role="switch" aria-checked={msgs} className="switch" onClick={() => setMsgs(!msgs)}><span /></button>
    </div>
    <BusyButton busy={busy} label="Saving…" type="button" className="btn-solid mt-4 w-full" disabled={busy} onClick={save}>Save</BusyButton>
    {status && <p className={`small mt-2 ${status.bad ? "form-error" : "muted-2"}`} role={status.bad ? "alert" : "status"}>{status.text}</p>}
  </div>;
}

export function describe(s: ReminderSettings & { messages?: boolean }) {
  const parts = [s.remind_at && `Daily at ${formatTime(s.remind_at)}`, s.last_call && "last call", s.messages && "messages"].filter(Boolean);
  return parts.length ? parts.join(" + ") : "Off";
}
function formatTime(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(Date.UTC(2000, 0, 1, h, m)).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
}
