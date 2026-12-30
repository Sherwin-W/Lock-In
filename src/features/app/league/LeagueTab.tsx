"use client";

import { useState } from "react";
import Link from "next/link";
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
import { ChatThread, type ChatMessage } from "../friends/ChatThread";
import { deleteLeague, transferLeague } from "../actions";
import { MemberHexagonSheet } from "../stats/MemberHexagon";
import { WinsWall, type ReactFn } from "../wins/WinsWall";
import type { LeagueSummary } from "../types";

export type LeagueView = "members" | "wins" | "chat" | "ranks";
type Member = WeekState["members"][number];

export function LeagueTab({ leagueId, leagueName, timeZone, createdBy, me, week, feed, urls, today, leagues, invite, socialPending, onSocial, onMessage,
  onReact, pendingReact, initialView = "members" }: {
  leagueId: string; leagueName: string; timeZone: string; createdBy: string; me: { id: string; name: string };
  week: WeekState; feed: FeedItem[]; urls: Record<string, string>; today: string; leagues: LeagueSummary[]; invite: React.ReactNode;
  socialPending: boolean; onSocial: SocialAction; onMessage: (userId: string) => void;
  onReact: ReactFn; pendingReact: string | null; initialView?: LeagueView;
}) {
  const [view, setView] = useState<LeagueView>(initialView);
  const [sheet, setSheet] = useState<"menu" | "invite" | "manage" | null>(null);
  const [hexFor, setHexFor] = useState<{ user_id: string; display_name: string } | null>(null);
  const isHost = createdBy === me.id;
  const [member, setMember] = useState<Member | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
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
      options={[{ id: "members", label: "Members" }, { id: "wins", label: "Wins" }, { id: "chat", label: "Chat" }, { id: "ranks", label: "Ranks" }]} />

    {view === "wins" && <WinsWall items={feed} urls={urls} today={today} onReact={onReact} pendingReact={pendingReact} />}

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
      <button type="button" className="chat-preview" onClick={() => setChatOpen(true)}>
        <span className="group-badge"><AppIcon name="league" size={22} /></span>
        <span className="min-w-0 flex-1 text-left"><strong>{leagueName} chat</strong><small>{activity.length} recent check-ins · open the group chat</small></span>
        <AppIcon name="chevron" size={18} />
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

    {chatOpen && <ChatThread meId={me.id} meName={me.name} threadId={`league-${leagueId}`} title={leagueName}
      subtitle={`${members.length} members`} seed={leagueId} extra={activity} onClose={() => setChatOpen(false)} />}

    <Sheet open={!!member} onClose={() => setMember(null)} title={member?.display_name ?? ""}>
      {member && <MemberSheet member={member} week={week} leader={member.user_id === createdBy} pending={socialPending}
        onCheer={() => onSocial("cheer", () => sendCheer(leagueId, member.user_id))}
        onMessage={() => { onMessage(member.user_id); setMember(null); }}
        onHexagon={() => { setHexFor({ user_id: member.user_id, display_name: member.display_name }); setMember(null); }} />}
    </Sheet>
    <Sheet open={sheet === "invite"} onClose={() => setSheet(null)} title="Invite friends">{invite}</Sheet>
    <Sheet open={sheet === "menu"} onClose={() => setSheet(null)} title="Leagues">
      {isHost && <button type="button" className="setting-row mb-2" onClick={() => setSheet("manage")}>
        <span className="setting-icon"><AppIcon name="crown" size={18} /></span>
        <span className="min-w-0 flex-1 text-left"><strong className="block">Manage {leagueName}</strong><small className="muted-2">Transfer hosting or delete the league</small></span>
        <AppIcon name="chevron" size={16} /></button>}
      <LeagueMenu current={leagueId} leagues={leagues} />
    </Sheet>
    <Sheet open={sheet === "manage"} onClose={() => setSheet(null)} title={`Manage ${leagueName}`} tall>
      <ManageLeague leagueId={leagueId} leagueName={leagueName} members={members.filter((m) => !m.is_me)} onDone={() => setSheet(null)} />
    </Sheet>
    <MemberHexagonSheet leagueId={leagueId} member={hexFor} onClose={() => setHexFor(null)} />
  </div>;
}

function MemberSheet({ member, week, leader, pending, onCheer, onMessage, onHexagon }: {
  member: Member; week: WeekState; leader: boolean; pending: boolean; onCheer: () => void; onMessage: () => void; onHexagon: () => void;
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
  </div>;
}

function LeagueMenu({ current, leagues }: { current: string; leagues: LeagueSummary[] }) {
  const router = useRouter();
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | null>(null);
  return <div className="league-menu">
    <h3 className="sheet-sub">Your leagues</h3>
    <ul className="person-list">{leagues.map((l) => <li key={l.id}>
      <Link href={`/league/${l.id}?tab=league`} className="league-pick">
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
              <button type="button" className="btn-solid flex-1" disabled={!!busy} onClick={transfer}>{busy === "transfer" ? "Transferring…" : "Yes, transfer"}</button>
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
        <button type="button" className="btn-ghost danger mt-3" disabled={!!busy || typed.trim().toLowerCase() !== leagueName.trim().toLowerCase()} onClick={remove}>
          {busy === "delete" ? "Deleting…" : "Delete league for everyone"}</button>
      </section>}
    {error && <p role="alert" className="form-error mt-3">{error}</p>}
  </div>;
}
