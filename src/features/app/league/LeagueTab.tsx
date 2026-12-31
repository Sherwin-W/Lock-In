"use client";

import { BusyButton } from "@/components/BusyButton";
import { useState } from "react";
import Link from "next/link";
import { LinkBusy } from "@/components/LinkBusy";
import { useRouter } from "next/navigation";
import { RankCrest } from "@/components/RankCrest";
import { Avatar } from "@/features/avatar/Avatar";
import { sendCheer } from "@/features/progression/social-actions";
import type { SocialAction } from "@/features/progression/PlanCard";
import { LP_PER_CHECKIN, RANKS, rankProgress } from "@/features/progression/ranks";
import type { WeekState } from "@/features/progression/types";
import type { FeedItem } from "@/features/review/types";
import { formatWeekRange } from "@/features/leaderboard/format";
import { AppIcon, Segmented, Sheet, useNow } from "../ui";
import type { ChatMessage } from "../friends/ChatThread";
import type { ChatSummary, ChatTarget } from "@/features/messages/types";
import { deleteLeague, leaveLeague, removeMember, transferLeague } from "../actions";
import { EditLeague } from "./EditLeague";
import type { DayHabit } from "@/features/checkin/types";
import { MemberHexagonSheet } from "../stats/MemberHexagon";
import { WinsWall, type EmojiFn, type ReactFn } from "../wins/WinsWall";
import type { LeagueSummary } from "../types";

export type LeagueView = "members" | "wins" | "chat" | "ranks";
type Member = WeekState["members"][number];

export function LeagueTab({ leagueId, leagueName, timeZone, createdBy, me, week, feed, urls, today, leagues, invite, socialPending, onSocial,
  onReact, onEmoji, pendingReact, habits, chat, onOpenChat, initialView = "members" }: {
  leagueId: string; leagueName: string; timeZone: string; createdBy: string; me: { id: string; name: string };
  week: WeekState; feed: FeedItem[]; urls: Record<string, string>; today: string; leagues: LeagueSummary[]; invite: React.ReactNode;
  socialPending: boolean; onSocial: SocialAction;
  onReact: ReactFn; onEmoji: EmojiFn; pendingReact: string | null; habits: DayHabit[];
  chat: ChatSummary | null; onOpenChat: (t: ChatTarget) => void; initialView?: LeagueView;
}) {
  const [view, setView] = useState<LeagueView>(initialView);
  const [sheet, setSheet] = useState<"menu" | "invite" | "manage" | "leave" | null>(null);
  const [removing, setRemoving] = useState<Member | null>(null);
  const [hexFor, setHexFor] = useState<{ user_id: string; display_name: string } | null>(null);
  const isHost = createdBy === me.id;
  const [member, setMember] = useState<Member | null>(null);
  const now = useNow();
  const members = [...week.members].sort((a, b) => b.points - a.points);
  const leagueLp = members.reduce((n, m) => n + m.points * LP_PER_CHECKIN, 0);
  const crest = Math.round(members.reduce((n, m) => n + rankProgress(m.points, week.habit_count).index, 0) / Math.max(1, members.length));
  const shared = week.days.filter((d) => d.participants >= 2).length;
  const doneToday = members.filter((m) => m.today_points > 0).length;
  const msLeft = now === null ? null : Date.parse(week.resets_at) - now;
  const resetIn = msLeft === null ? "" : msLeft > 86_400_000 ? `${Math.floor(msLeft / 86_400_000)}d ${Math.floor((msLeft % 86_400_000) / 3_600_000)}h` : `${Math.max(0, Math.floor(msLeft / 3_600_000))}h`;

  // Real check-ins appear in the group chat, like clan activity.
  const activity: ChatMessage[] = feed.slice(0, 30).map((f) => ({
    id: `act-${f.checkin_id}`, from: "system", kind: "system", at: Date.parse(f.created_at),
    text: `${f.is_me ? "You" : f.display_name} checked in: ${f.habit_label}`,
    who: { id: f.user_id, name: f.display_name },
  }));

  return <div className="tab-page">
    <section className="clan-card">
      <button type="button" className="clan-menu icon-btn" onClick={() => setSheet("menu")} aria-label="League options"><AppIcon name="more" /></button>
      <RankCrest level={crest} size={78} />
      <h1 className="clan-name">{leagueName}</h1>
      <p className="clan-sub">Invite only · {timeZone.replaceAll("_", " ")}</p>
      <dl className="clan-stats">
        <div><dt>League LP</dt><dd>{leagueLp}</dd></div>
        <div><dt>Members</dt><dd>{members.length}/50</dd></div>
        <div><dt>Today</dt><dd>{doneToday}/{members.length}</dd></div>
      </dl>
      <div className="clan-quest">
        <span><AppIcon name="users" size={15} /> Duo days {shared}/3</span>
        <span className="progress thin"><span style={{ width: `${Math.min(100, (shared / 3) * 100)}%` }} /></span>
        <span suppressHydrationWarning>{resetIn && `Resets in ${resetIn}`}</span>
      </div>
      {createdBy === me.id && <button type="button" className="btn-solid mt-3" onClick={() => setSheet("invite")}><AppIcon name="plus" size={16} />Invite</button>}
    </section>

    <Segmented label="League view" value={view} onChange={setView}
      options={[{ id: "members", label: "Members" }, { id: "wins", label: "Wins" }, { id: "chat", label: "Chat", badge: chat?.unread || undefined }, { id: "ranks", label: "Ranks" }]} />

    {view === "wins" && <WinsWall items={feed} urls={urls} today={today} onReact={onReact} onEmoji={onEmoji} pendingReact={pendingReact} />}

    {view === "members" && <section className="panel">
      <div className="panel-row"><h2 className="panel-title">This week</h2><span className="tab-kicker">{formatWeekRange(week.week_start, week.week_end)}</span></div>
      <ol className="member-list">{members.map((m, i) => {
        const r = rankProgress(m.points, week.habit_count);
        return <li key={m.user_id}><button type="button" className={`member ${m.is_me ? "me" : ""}`} onClick={() => setMember(m)}>
          <span className="member-pos">{i + 1}</span>
          <Avatar name={m.display_name} seed={m.user_id} size={42} badge={<RankCrest level={r.index} size={22} />} />
          <span className="min-w-0 flex-1 text-left">
            <strong className="truncate block">{m.display_name}{m.is_me && <span className="you"> you</span>}</strong>
            <small>{m.user_id === createdBy ? "Leader" : "Member"} · {m.today_points}/{week.habit_count} today</small>
          </span>
          <span className="member-lp"><b>{r.lp}</b><small>LP</small></span>
        </button></li>;
      })}</ol>
    </section>}

    {view === "chat" && <section className="panel">
      <button type="button" className="chat-preview" onClick={() => onOpenChat({ kind: "league", leagueId })}
        aria-label={`${leagueName}: open the group chat${chat?.unread ? `, ${chat.unread} unread` : ""}`}>
        <span className="group-badge"><AppIcon name="league" size={22} /></span>
        <span className="min-w-0 flex-1 text-left"><strong>{leagueName} chat</strong>
          <small className="truncate block">{chat?.last && !chat.last.deleted && !chat.last.hidden
            ? `${chat.last.mine ? "You" : chat.last.sender_name}: ${chat.last.body}`
            : `${members.length} members · open the group chat`}</small></span>
        {chat?.unread ? <span className="chat-unread" aria-label={`${chat.unread} unread`}>{chat.unread}</span> : <AppIcon name="chevron" size={18} />}
      </button>
      <ul className="activity">{activity.slice(0, 6).map((a) => <li key={a.id}>{a.who && <Avatar name={a.who.name} seed={a.who.id} size={24} />}{a.text}</li>)}</ul>
    </section>}

    {view === "ranks" && <section className="panel">
      <h2 className="panel-title">Crest ladder</h2>
      <p className="small muted-2 mb-2">Each check-in is {LP_PER_CHECKIN} LP. Crests reset to Seedling every Monday; your history stays.</p>
      <ol className="ladder">{[...RANKS.keys()].reverse().map((i) => {
        const here = members.filter((m) => rankProgress(m.points, week.habit_count).index === i);
        return <li key={i} className={here.length ? "lit" : ""}>
          <RankCrest level={i} size={44} />
          <span className="min-w-0 flex-1"><strong>{RANKS[i].name}</strong><small>{RANKS[i].days * week.habit_count * LP_PER_CHECKIN} LP</small></span>
          <span className="ladder-who">{here.map((m) => <Avatar key={m.user_id} name={m.display_name} seed={m.user_id} size={28} />)}</span>
        </li>;
      })}</ol>
    </section>}


    <Sheet open={!!member} onClose={() => setMember(null)} title={member?.display_name ?? ""}>
      {member && <MemberSheet member={member} week={week} leader={member.user_id === createdBy} pending={socialPending}
        onRemove={isHost && !member.is_me ? () => { setRemoving(member); setMember(null); } : undefined}
        onCheer={() => onSocial("cheer", () => sendCheer(leagueId, member.user_id))}
        onMessage={() => { onOpenChat({ kind: "dm", userId: member.user_id }); setMember(null); }}
        onHexagon={() => { setHexFor({ user_id: member.user_id, display_name: member.display_name }); setMember(null); }} />}
    </Sheet>
    <Sheet open={sheet === "invite"} onClose={() => setSheet(null)} title="Invite friends">{invite}</Sheet>
    <Sheet open={sheet === "menu"} onClose={() => setSheet(null)} title="Leagues">
      {isHost && <button type="button" className="setting-row mb-2" onClick={() => setSheet("manage")}>
        <span className="setting-icon"><AppIcon name="crown" size={18} /></span>
        <span className="min-w-0 flex-1 text-left"><strong className="block">Manage {leagueName}</strong><small className="muted-2">Edit habits, transfer hosting or delete</small></span>
        <AppIcon name="chevron" size={16} /></button>}
      {!isHost && <button type="button" className="setting-row mb-2" onClick={() => setSheet("leave")}>
        <span className="setting-icon"><AppIcon name="leave" size={18} /></span>
        <span className="min-w-0 flex-1 text-left"><strong className="block">Leave {leagueName}</strong><small className="muted-2">Your check-ins here are removed</small></span>
        <AppIcon name="chevron" size={16} /></button>}
      <LeagueMenu current={leagueId} leagues={leagues} />
    </Sheet>
    <Sheet open={sheet === "manage"} onClose={() => setSheet(null)} title={`Manage ${leagueName}`} tall>
      <EditLeague leagueId={leagueId} leagueName={leagueName} habits={habits} />
      <ManageLeague leagueId={leagueId} leagueName={leagueName} members={members.filter((m) => !m.is_me)} onDone={() => setSheet(null)} />
    </Sheet>
    <Sheet open={sheet === "leave"} onClose={() => setSheet(null)} title={`Leave ${leagueName}?`}>
      <LeaveLeague leagueId={leagueId} leagueName={leagueName} onCancel={() => setSheet(null)} />
    </Sheet>
    <Sheet open={!!removing} onClose={() => setRemoving(null)} title={`Remove ${removing?.display_name ?? ""}?`}>
      {removing && <RemoveMember leagueId={leagueId} member={removing} onDone={() => setRemoving(null)} />}
    </Sheet>
    <MemberHexagonSheet leagueId={leagueId} member={hexFor} onClose={() => setHexFor(null)} />
  </div>;
}

function MemberSheet({ member, week, leader, pending, onCheer, onMessage, onHexagon, onRemove }: {
  member: Member; week: WeekState; leader: boolean; pending: boolean; onCheer: () => void; onMessage: () => void; onHexagon: () => void;
  onRemove?: () => void;
}) {
  const r = rankProgress(member.points, week.habit_count);
  const sent = week.social?.sent.includes(member.user_id);
  return <div className="friend-profile">
    <Avatar name={member.display_name} seed={member.user_id} size={90} badge={<RankCrest level={r.index} size={40} />} />
    <p className="small muted-2">{r.rank.name}{leader ? " · Leader" : ""}</p>
    <div className="tile-grid three">
      <div className="tile"><span className="tile-label">LP</span><strong className="tile-value">{r.lp}</strong></div>
      <div className="tile"><span className="tile-label">Today</span><strong className="tile-value">{member.today_points}/{week.habit_count}</strong></div>
      <div className="tile"><span className="tile-label">Active days</span><strong className="tile-value">{member.active_days}</strong></div>
    </div>
    <div className="flex flex-wrap gap-2 justify-center">
      <button type="button" className="pill-btn" onClick={onHexagon}><AppIcon name="stats" size={16} />View hexagon</button>
      {!member.is_me && <>
        <button type="button" className={`pill-btn ${sent ? "on" : ""}`} disabled={sent || pending} onClick={onCheer}><AppIcon name="hand" size={16} />{sent ? "High-five sent" : "High-five"}</button>
        <button type="button" className="pill-btn accent" onClick={onMessage}><AppIcon name="friends" size={16} />Message</button>
      </>}
    </div>
    {onRemove && <button type="button" className="text-btn danger-text mt-4" onClick={onRemove}><AppIcon name="userMinus" size={16} /> Remove from league</button>}
  </div>;
}

function LeagueMenu({ current, leagues }: { current: string; leagues: LeagueSummary[] }) {
  const router = useRouter();
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | null>(null);
  return <div className="league-menu">
    <h3 className="sheet-sub">Your leagues</h3>
    <ul className="person-list">{leagues.map((l) => <li key={l.id}>
      <Link href={`/league/${l.id}?tab=league`} className="league-pick"><LinkBusy />
        <span className="group-badge small"><AppIcon name="league" size={18} /></span>
        <span className="min-w-0 flex-1 truncate">{l.name}</span>
        {l.id === current ? <span className="count-pill">Here</span> : <AppIcon name="chevron" size={16} />}
      </Link></li>)}</ul>
    <h3 className="sheet-sub">Join with a link</h3>
    <form className="flex gap-2" onSubmit={(e) => {
      e.preventDefault();
      const token = link.trim().match(/invite\/([A-Za-z0-9_-]+)/)?.[1] ?? (/^[A-Za-z0-9_-]{20,}$/.test(link.trim()) ? link.trim() : null);
      if (!token) return setError("Paste the whole invite link your friend sent.");
      router.push(`/invite/${token}`);
    }}>
      <input className="search" value={link} onChange={(e) => { setLink(e.target.value); setError(null); }} placeholder="https://…/invite/…" aria-label="Invite link" />
      <button type="submit" className="pill-btn accent">Join</button>
    </form>
    {error && <p role="alert" className="small text-red-600 mt-2">{error}</p>}
    <Link href="/#create-league" className="btn-ghost mt-4"><AppIcon name="plus" size={16} />Start a new league</Link>
  </div>;
}

/** Host controls. Transfer is the recommended path; delete needs the league's name typed. */
function ManageLeague({ leagueId, leagueName, members, onDone }: {
  leagueId: string; leagueName: string; members: Member[]; onDone: () => void;
}) {
  const router = useRouter();
  const [to, setTo] = useState(members[0]?.user_id ?? "");
  const [confirmTransfer, setConfirmTransfer] = useState(false);
  const [showDelete, setShowDelete] = useState(members.length === 0);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState<"transfer" | "delete" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const target = members.find((m) => m.user_id === to);

  async function transfer() {
    if (!target) return;
    setBusy("transfer"); setError(null);
    try {
      const res = await transferLeague(leagueId, target.user_id);
      if (!res.ok) return setError(res.error);
      onDone(); router.refresh();
    } catch { setError("Couldn't connect. Please try again."); } finally { setBusy(null); }
  }
  async function remove() {
    setBusy("delete"); setError(null);
    try {
      const res = await deleteLeague(leagueId, typed);
      if (!res.ok) return setError(res.error);
      router.push("/"); router.refresh();
    } catch { setError("Couldn't connect. Please try again."); } finally { setBusy(null); }
  }

  return <div className="manage">
    <section className="manage-card recommended">
      <p className="manage-badge"><AppIcon name="sparkle" size={14} /> Recommended</p>
      <h3>Transfer hosting</h3>
      <p className="small muted-2">Hand {leagueName} to another member. Everyone keeps their check-ins, photos and crests, and you stay in the league as a member.</p>
      {members.length ? <>
        <label className="block mt-3"><span className="label">New host</span>
          <select className="field" value={to} onChange={(e) => { setTo(e.target.value); setConfirmTransfer(false); }}>
            {members.map((m) => <option key={m.user_id} value={m.user_id}>{m.display_name}</option>)}
          </select></label>
        {!confirmTransfer
          ? <button type="button" className="btn-solid mt-3 w-full" onClick={() => setConfirmTransfer(true)}><AppIcon name="crown" size={16} />Transfer to {target?.display_name}</button>
          : <div className="confirm-box">
            {target && <Avatar name={target.display_name} seed={target.user_id} size={40} />}
            <p className="small mt-2"><strong>{target?.display_name}</strong> becomes the host. Only they can invite people, manage or delete the league after this.</p>
            <div className="flex gap-2 mt-2">
              <BusyButton busy={busy === "transfer"} label="Transferring…" type="button" className="btn-solid flex-1" disabled={!!busy} onClick={transfer}>Yes, transfer</BusyButton>
              <button type="button" className="btn-ghost flex-1" disabled={!!busy} onClick={() => setConfirmTransfer(false)}>Cancel</button>
            </div>
          </div>}
      </> : <p className="small mt-2">Nobody else is in this league yet, so there&apos;s no one to hand it to.</p>}
    </section>

    {!showDelete ? <button type="button" className="text-btn danger-text mt-4" onClick={() => setShowDelete(true)}>I want to delete the league instead</button>
      : <section className="manage-card danger">
        <h3><AppIcon name="trash" size={18} /> Delete league</h3>
        <p className="small">This permanently removes {leagueName} for everyone{members.length ? ` (${members.length} other ${members.length === 1 ? "member" : "members"})` : ""}: every check-in, photo, chat activity and crest. It can&apos;t be undone.</p>
        {members.length > 0 && <p className="small advise"><AppIcon name="info" size={14} /> We advise transferring instead, so your friends keep their progress.</p>}
        <label className="block mt-3"><span className="label">Type <strong>{leagueName}</strong> to confirm</span>
          <input className="field" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" /></label>
        <BusyButton busy={busy === "delete"} label="Deleting…" type="button" className="btn-ghost danger mt-3" disabled={!!busy || typed.trim().toLowerCase() !== leagueName.trim().toLowerCase()} onClick={remove}>
          Delete league for everyone</BusyButton>
      </section>}
    {error && <p role="alert" className="form-error mt-3">{error}</p>}
  </div>;
}

/** A member leaves. Their check-ins and photos in this league are deleted. */
function LeaveLeague({ leagueId, leagueName, onCancel }: { leagueId: string; leagueName: string; onCancel: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function leave() {
    setBusy(true); setError(null);
    try {
      const res = await leaveLeague(leagueId);
      if (!res.ok) return setError(res.error);
      router.push("/"); router.refresh();
    } catch { setError("Couldn't connect. Please try again."); } finally { setBusy(false); }
  }
  return <div>
    <p className="small">You&apos;ll stop seeing {leagueName}, and your check-ins, photos and points in it are deleted. You can come back with a new invite, starting fresh.</p>
    <div className="flex gap-2 mt-4">
      <BusyButton busy={busy} label="Leaving…" type="button" className="btn-ghost danger flex-1" disabled={busy} onClick={leave}>Leave league</BusyButton>
      <button type="button" className="btn-ghost flex-1" disabled={busy} onClick={onCancel}>Stay</button>
    </div>
    {error && <p role="alert" className="form-error mt-3">{error}</p>}
  </div>;
}

/** Host removes a member. The invite link is renewed so the old one stops working. */
function RemoveMember({ leagueId, member, onDone }: { leagueId: string; member: Member; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function remove() {
    setBusy(true); setError(null);
    try {
      const res = await removeMember(leagueId, member.user_id);
      if (!res.ok) return setError(res.error);
      onDone();
    } catch { setError("Couldn't connect. Please try again."); } finally { setBusy(false); }
  }
  return <div>
    <div className="flex items-center gap-3"><Avatar name={member.display_name} seed={member.user_id} size={44} />
      <p className="small min-w-0">{member.display_name}&apos;s check-ins and photos in this league are deleted, and they stop seeing it.</p></div>
    <p className="small advise mt-3"><AppIcon name="link" size={14} /> Your invite link changes too, so the old one stops working. Share the new one with anyone still on their way.</p>
    <div className="flex gap-2 mt-4">
      <BusyButton busy={busy} label="Removing…" type="button" className="btn-ghost danger flex-1" disabled={busy} onClick={remove}>{`Remove ${member.display_name}`}</BusyButton>
      <button type="button" className="btn-ghost flex-1" disabled={busy} onClick={onDone}>Cancel</button>
    </div>
    {error && <p role="alert" className="form-error mt-3">{error}</p>}
  </div>;
}
