"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { TodayChecklist } from "@/features/checkin/TodayChecklist";
import { Standings } from "@/features/leaderboard/Standings";
import { Icon } from "@/components/Icon";
import { formatWeekRange } from "@/features/leaderboard/format";
import { RankCrest } from "@/components/RankCrest";
import { RankPanel } from "./RankPanel";
import { TogetherQuest } from "./TogetherQuest";
import { WeeklyRhythm } from "./WeeklyRhythm";
import { RANKS, rankProgress } from "./ranks";
import { getLeagueSnapshot, type LeagueSnapshot } from "./actions";
import { submitCheckin, undoCheckin } from "@/features/checkin/actions";
import { prepareProof, ProofError, proofFormData } from "@/features/checkin/photo";
import { friendlyError, type ActionResult } from "@/lib/result";
import { ProofFeed } from "@/features/review/ProofFeed";
import type { SocialAction } from "./PlanCard";

export function LeagueExperience({ leagueId, leagueName, timeZone, initial, invite, localDemo }: {
  leagueId: string; leagueName: string; timeZone: string; initial: LeagueSnapshot; invite: React.ReactNode; localDemo: boolean;
}) {
  const [snapshot, setSnapshot] = useState(initial);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [socialPending, setSocialPending] = useState(false);
  const [socialMessage, setSocialMessage] = useState<{ error?: string; success?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const [promotion, setPromotion] = useState<number | null>(null);
  const [sync, setSync] = useState<"live" | "updating" | "offline">("live");
  const busy = useRef(false);
  const refreshing = useRef(false);
  const revision = useRef(0);
  const mounted = useRef(true);
  const me = snapshot.week.members.find((m) => m.is_me);
  useEffect(() => { if (!busy.current) setSnapshot(initial); }, [initial]);

  const refresh = useCallback(async () => {
    if (busy.current || refreshing.current || document.visibilityState !== "visible") return;
    refreshing.current = true;
    const startedAt = revision.current;
    setSync("updating");
    try {
      const response = await getLeagueSnapshot(leagueId);
      if (!mounted.current || startedAt !== revision.current) return;
      if (response.ok) { setSnapshot(response.data); setSync("live"); }
      else setSync("offline");
    } catch { if (mounted.current && startedAt === revision.current) setSync("offline"); }
    finally { refreshing.current = false; }
  }, [leagueId]);

  useEffect(() => {
    mounted.current = true;
    const resume = () => { void refresh(); };
    const offline = () => setSync("offline");
    const timer = setInterval(resume, 20000);
    window.addEventListener("focus", resume);
    window.addEventListener("online", resume);
    window.addEventListener("offline", offline);
    document.addEventListener("visibilitychange", resume);
    return () => {
      mounted.current = false; clearInterval(timer);
      window.removeEventListener("focus", resume); window.removeEventListener("online", resume);
      window.removeEventListener("offline", offline); document.removeEventListener("visibilitychange", resume);
    };
  }, [refresh]);
  useEffect(() => { setFeedback(""); setPromotion(null); setSocialMessage({}); }, [snapshot.today.date]);
  useEffect(() => {
    if (promotion === null) return;
    const timeout = setTimeout(() => setPromotion(null), 8000);
    return () => clearTimeout(timeout);
  }, [promotion]);

  async function toggle(habitId: string, date: string, file?: File) {
    if (busy.current) return;
    busy.current = true; revision.current += 1;
    setPendingId(habitId); setError(null); setFeedback(""); setPromotion(null);
    try {
      const response = file
        ? await submitCheckin(proofFormData(await prepareProof(file), { league_id: leagueId, habit_id: habitId }))
        : await undoCheckin(leagueId, habitId, date);
      if (!response.ok) { setError(response.error); return; }
      const before = rankProgress(me?.points ?? 0, snapshot.week.habit_count);
      const after = rankProgress(response.data.week.members.find((m) => m.is_me)?.points ?? 0, response.data.week.habit_count);
      const newDay = response.data.today.date !== snapshot.today.date;
      const delta = after.lp - before.lp;
      setSnapshot(response.data); setSync("live");
      const yesterday = file && response.data.today.grace && response.data.today.grace.points > (snapshot.today.grace?.points ?? 0);
      setFeedback(yesterday ? `Saved to yesterday (${response.data.today.grace!.date}). ${delta > 0 ? "+" + delta + " LP." : "Your previous week is updated."}` : newDay ? "A fresh day is here. Your checklist is up to date." : delta > 0 ? `+${delta} LP. A little better than before.` : delta < 0 ? `Check-in undone. ${-delta} LP removed.` : "All synced. Your check-in is saved.");
      if (file && after.index > before.index && response.data.week.week_start === snapshot.week.week_start) setPromotion(after.index);
    } catch (e) { setError(e instanceof ProofError ? friendlyError(e.message) : "Couldn’t save right now. Check your connection."); if (!(e instanceof ProofError)) setSync("offline"); }
    finally { busy.current = false; setPendingId(null); }
  }

  async function reviewAction(work: () => Promise<ActionResult>): Promise<ActionResult> {
    if (busy.current) return { ok: false, error: "Please wait for your current change to finish." };
    busy.current = true; revision.current += 1; setPendingId("review");
    try {
      const response = await work();
      if (response.ok) {
        const updated = await getLeagueSnapshot(leagueId);
        if (updated.ok) { setSnapshot(updated.data); setSync("live"); }
        else setSync("offline");
      }
      return response;
    } finally { busy.current = false; setPendingId(null); }
  }

  const socialAction: SocialAction = async (key, work) => {
    if (busy.current) return;
    busy.current = true; revision.current += 1; setSocialPending(true); setSocialMessage({});
    try {
      const response = await work();
      if (response.ok) {
        setSnapshot((s) => ({ ...s, week: { ...s.week, social: response.data } }));
        setSocialMessage({ success: key === "cheer" ? "High-five sent. A little encouragement goes a long way." : "Your plan is up to date." });
        setSync("live");
      } else setSocialMessage({ error: response.error });
    } catch { setSocialMessage({ error: "Couldn’t connect. Please try again." }); setSync("offline"); }
    finally { busy.current = false; setSocialPending(false); }
  };

  return <>
    <div className="page-heading mt-0"><div><p className="eyebrow">{formatWeekRange(snapshot.week.week_start, snapshot.week.week_end)} · Your weekly adventure</p><h1>{leagueName}</h1><p className="small muted">Show up for yourself. Root for each other.</p></div><span className="pill"><Icon name="people" size={14} />{snapshot.week.members.length} {snapshot.week.members.length === 1 ? "player" : "friends"}</span></div>
    <div className={`sync-status ${sync}`}><span role="status">{sync === "live" ? "Up to date · refreshes automatically" : sync === "updating" ? "Catching up…" : "Offline or unable to refresh · showing saved progress"}</span><button onClick={() => refresh()} disabled={pendingId !== null || socialPending || sync === "updating"}>Refresh</button></div>
    <div className="league-grid">
      <div className="stack league-primary">
        <TodayChecklist localDemo={localDemo} today={snapshot.today} timeZone={timeZone} pendingId={socialPending ? "social" : pendingId} error={error} feedback={feedback} onToggle={toggle} />
        <TogetherQuest week={snapshot.week} canInvite={Boolean(invite)} leagueId={leagueId} today={snapshot.today} timeZone={timeZone} pending={socialPending || pendingId !== null} onAction={socialAction} message={socialMessage} />
        <ProofFeed leagueId={leagueId} items={snapshot.feed} urls={snapshot.urls} onAction={reviewAction} pending={pendingId !== null || socialPending} />
        <WeeklyRhythm week={snapshot.week} timeZone={timeZone} />
      </div>
      <aside className="stack league-aside">
        <RankPanel points={me?.points ?? 0} habitCount={snapshot.week.habit_count} />
        <Standings standings={{ week_start: snapshot.week.week_start, week_end: snapshot.week.week_end, rows: snapshot.week.members }} />
        {invite}
      </aside>
    </div>
    {promotion !== null && <div className="promotion" role="status" aria-live="polite">
      <RankCrest level={promotion} size={65} /><div><p className="eyebrow">Promoted!</p><strong>{RANKS[promotion].name} unlocked</strong><p>You showed up. It&apos;s starting to show.</p></div>
      <button onClick={() => setPromotion(null)} aria-label="Dismiss promotion">×</button>
    </div>}
  </>;
}
