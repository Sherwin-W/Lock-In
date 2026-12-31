"use client";

import { useCallback, useState } from "react";
import { RankCrest } from "@/components/RankCrest";
import { ProofSheet } from "@/features/checkin/ProofSheet";
import type { ReadyProof } from "@/features/media/prepare";
import type { SendStage } from "@/features/media/upload";
import type { DayHabit, DayState, TodayState } from "@/features/checkin/types";
import { PlanCard, type SocialAction } from "@/features/progression/PlanCard";
import { LP_PER_CHECKIN, rankProgress } from "@/features/progression/ranks";
import type { WeekState } from "@/features/progression/types";
import type { FeedItem } from "@/features/review/types";
import { AppIcon, Segmented, Sheet } from "../ui";
import { weeklyQuests } from "./weekly";
import { Thumbs } from "../wins/reactions";
import { ProofMedia } from "../wins/ProofMedia";
import type { Wins } from "../wins/useWins";
import { InboxButton } from "../inbox/Inbox";
import { CaptionField, FirstRunTour, RestDayCard } from "./extras";
import { WeekRecapCard } from "./WeekRecap";

type View = "daily" | "weekly";

export function TasksTab({ leagueId, today, week, feed, urls, timeZone, pendingId, socialPending, localDemo, onUndo, onCheckIn, wins, onSocial,
  rest, restBusy, onRest, onCaption, unread, onInbox, garden }: {
  leagueId: string; today: TodayState; week: WeekState; feed: FeedItem[]; urls: Record<string, string>; timeZone: string;
  pendingId: string | null; socialPending: boolean; localDemo: boolean;
  onUndo: (habitId: string, date: string) => Promise<void>; wins: Wins;
  /** Null when it worked, otherwise what to tell the person. */
  onCheckIn: (habitId: string, date: string, proof: ReadyProof, onStage: (s: SendStage) => void, signal: AbortSignal) => Promise<string | null>;
  onSocial: SocialAction;
  rest: { today: boolean; left: number }; restBusy: boolean; onRest: (rest: boolean) => void;
  onCaption: (checkinId: string, caption: string) => Promise<boolean>; unread: number; onInbox: () => void;
  garden: React.ReactNode;
}) {
  const [view, setView] = useState<View>("daily");
  const [open, setOpen] = useState<{ habit: DayHabit; date: string } | null>(null);
  const [planOpen, setPlanOpen] = useState(false);
  const [adding, setAdding] = useState<{ habit: DayHabit; date: string } | null>(null);
  const stopAdding = useCallback(() => setAdding(null), []);
  const me = week.members.find((m) => m.is_me);
  const rank = rankProgress(me?.points ?? 0, week.habit_count);
  const quests = weeklyQuests(week);
  const left = today.habits.filter((h) => !h.completed).length;
  const date = new Date(`${today.date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });

  const proofFor = (checkinId: string | null) => feed.find((f) => f.checkin_id === checkinId)?.proofs[0];
  /** The small picture for a check-in of yours (a video's poster). */
  const photoFor = (checkinId: string | null) => { const p = proofFor(checkinId); return p && urls[p.thumb ?? p.path]; };

  const rows = (day: DayState) => <ul className="task-list">{day.habits.map((h) => {
    const busy = pendingId === h.habit_id;
    const photo = h.completed ? photoFor(h.checkin_id) : undefined;
    return <li key={h.habit_id}>
      <button type="button" className={`task ${h.completed ? "task-done" : ""}`} aria-busy={busy} disabled={!!pendingId}
        aria-label={`${h.label}${day.date !== today.date ? " (yesterday)" : ""}${h.completed ? ", done" : ", add a photo or video"}`}
        onClick={() => h.completed ? setOpen({ habit: h, date: day.date }) : setAdding({ habit: h, date: day.date })}>
        <span className="task-thumb">
          {/* eslint-disable-next-line @next/next/no-img-element -- authorized short-lived URL */}
          {photo ? <img src={photo} alt="" /> : <AppIcon name={h.completed ? "check" : "camera"} size={20} />}
        </span>
        <span className="task-text"><strong>{h.label}</strong>
          <small className="truncate">{busy ? "Saving…" : h.completed ? (h.caption ? `“${h.caption}”` : "Done · tap to see or add a caption") : "Tap to add a photo or video"}</small></span>
        <span className="task-lp">{h.completed ? `+${LP_PER_CHECKIN}` : `${LP_PER_CHECKIN} LP`}</span>
      </button>
    </li>;
  })}</ul>;

  return <div className="tab-page">
    {adding && <ProofSheet label={adding.habit.label} onClose={stopAdding}
      onSend={(proof, onStage, signal) => onCheckIn(adding.habit.habit_id, adding.date, proof, onStage, signal)} />}
    <header className="tab-head">
      <div className="min-w-0"><p className="tab-kicker">{date}</p><h1 className="tab-title">Tasks</h1></div>
      <div className="head-side"><InboxButton unread={unread} onOpen={onInbox} />
        <div className="head-rank"><RankCrest level={rank.index} size={38} /><span><strong>{rank.lp}</strong> LP</span></div></div>
    </header>
    {garden}
    <FirstRunTour />

    <Segmented label="Task type" value={view} onChange={setView}
      options={[{ id: "daily", label: "Daily", badge: left || undefined }, { id: "weekly", label: "Weekly", badge: quests.filter((q) => !q.done).length || undefined }]} />

    {view === "daily" ? <>
      <WeekRecapCard leagueId={leagueId} today={today.date} />
      <section className="panel">
        <div className="panel-row"><h2 className="panel-title">Today</h2>
          <span className="count-pill">{today.habits.length - left}/{today.habits.length}</span></div>
        <div className="progress"><span style={{ width: `${((today.habits.length - left) / Math.max(1, today.habits.length)) * 100}%` }} /></div>
        {rows(today)}
        {left === 0 && <p className="all-done">That&apos;s your day, done. See you tomorrow.</p>}
      </section>
      <RestDayCard restToday={rest.today} restLeft={rest.left} anyDone={left < today.habits.length} busy={restBusy} onRest={onRest} />
      {today.grace && <details className="panel grace">
        <summary>Yesterday · still open until 2 am</summary>
        {rows(today.grace)}
      </details>}
      <p className="hint"><AppIcon name="camera" size={14} /> Any photo works for now.
        {localDemo && <span className="whitespace-nowrap">No camera? <a href="/api/local/sample-photo" download>Get a sample photo</a></span>}</p>
    </> : <>
      <section className="panel">
        <div className="panel-row"><h2 className="panel-title">This week</h2>
          <span className="count-pill">{quests.filter((q) => q.done).length}/{quests.length}</span></div>
        <ul className="quest-list">{quests.map((q) => <li key={q.id} className={q.done ? "done" : ""}>
          <span className="quest-icon"><AppIcon name={q.done ? "check" : "sparkle"} size={18} /></span>
          <span className="min-w-0 flex-1"><strong>{q.title}</strong><small>{q.detail}</small>
            <span className="progress thin"><span style={{ width: `${(q.current / q.goal) * 100}%` }} /></span></span>
          <span className="quest-side"><b>{q.current}/{q.goal}</b><small>{q.reward}</small></span>
        </li>)}</ul>
      </section>
      <button type="button" className="panel panel-button" onClick={() => setPlanOpen(true)}>
        <AppIcon name="users" /><span className="min-w-0 flex-1 text-left"><strong>{week.social?.plan ? week.social.plan.label : "Plan a session together"}</strong>
          <small>{week.social?.plan ? "You have a plan coming up" : "Pick a habit and a time with a friend"}</small></span><AppIcon name="chevron" size={18} />
      </button>
      <p className="hint">Weekly tasks reset Monday. Rest days never break anything.</p>
    </>}

    <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.habit.label ?? ""}>
      {open && <div className="done-sheet">
        {(() => { const proof = proofFor(open.habit.checkin_id); return proof
          ? <ProofMedia proof={proof} poster={photoFor(open.habit.checkin_id)} wins={wins} alt={`Your ${proof.kind} for ${open.habit.label}`} />
          : <div className="done-photo empty"><AppIcon name="check" size={32} /></div>; })()}
        <p className="small muted-2">Counted for {open.date}. +{LP_PER_CHECKIN} LP.</p>
        {open.habit.checkin_id && <CaptionField key={open.habit.checkin_id} initial={open.habit.caption ?? null}
          onSave={(c) => onCaption(open.habit.checkin_id!, c)} />}
        {(() => { const item = feed.find((f) => f.checkin_id === open.habit.checkin_id); return item ? <Thumbs item={item} onReact={async () => {}} pending /> : null; })()}
        {open.habit.status === "clear" || open.habit.status === null
          ? <button type="button" className="btn-ghost danger" disabled={!!pendingId}
            onClick={async () => { await onUndo(open.habit.habit_id, open.date); setOpen(null); }}>Undo this check-in</button>
          : <p className="small muted-2">This check-in is being reviewed, so it can&apos;t be undone.</p>}
      </div>}
    </Sheet>

    <Sheet open={planOpen} onClose={() => setPlanOpen(false)} title="Plan together">
      {week.social && <PlanCard leagueId={leagueId} today={today} timeZone={timeZone} social={week.social} pending={socialPending} onAction={onSocial} />}
    </Sheet>
  </div>;
}
