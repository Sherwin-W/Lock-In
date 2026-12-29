"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { RankCrest } from "@/components/RankCrest";
import { sendCheer } from "@/features/progression/social-actions";
import type { SocialAction } from "@/features/progression/PlanCard";
import { LP_PER_CHECKIN, RANKS, rankProgress } from "@/features/progression/ranks";
import type { WeekState } from "@/features/progression/types";
import type { FeedItem } from "@/features/review/types";
import { formatWeekRange } from "@/features/leaderboard/format";
import { AppIcon, Avatar, Segmented, Sheet, useNow } from "../ui";
import { ChatThread, type ChatMessage } from "../friends/ChatThread";
import type { LeagueSummary } from "../types";

type View = "members" | "chat" | "ranks";
type Member = WeekState["members"][number];

export function LeagueTab({ leagueId, leagueName, timeZone, createdBy, me, week, feed, leagues, invite, socialPending, onSocial, onMessage }: {
  leagueId: string; leagueName: string; timeZone: string; createdBy: string; me: { id: string; name: string };
  week: WeekState; feed: FeedItem[]; leagues: LeagueSummary[]; invite: React.ReactNode;
  socialPending: boolean; onSocial: SocialAction; onMessage: (userId: string) => void;
}) {
  const [view, setView] = useState<View>("members");
  const [sheet, setSheet] = useState<"menu" | "invite" | null>(null);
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
      options={[{ id: "members", label: "Members" }, { id: "chat", label: "Chat" }, { id: "ranks", label: "Ranks" }]} />

    {view === "members" && <section className="panel">
      <div className="panel-row"><h2 className="panel-title">This week</h2><span className="tab-kicker">{formatWeekRange(week.week_start, week.week_end)}</span></div>
      <ol className="member-list">{members.map((m, i) => {
        const r = rankProgress(m.points, week.habit_count);
        return <li key={m.user_id}><button type="button" className={`member ${m.is_me ? "me" : ""}`} onClick={() => setMember(m)}>
          <span className="member-pos">{i + 1}</span>
          <RankCrest level={r.index} size={34} />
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
      <ul className="activity">{activity.slice(0, 6).map((a) => <li key={a.id}><AppIcon name="check" size={14} />{a.text}</li>)}</ul>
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
        onMessage={() => { onMessage(member.user_id); setMember(null); }} />}
    </Sheet>
    <Sheet open={sheet === "invite"} onClose={() => setSheet(null)} title="Invite friends">{invite}</Sheet>
    <Sheet open={sheet === "menu"} onClose={() => setSheet(null)} title="Leagues"><LeagueMenu current={leagueId} leagues={leagues} /></Sheet>
  </div>;
}

function MemberSheet({ member, week, leader, pending, onCheer, onMessage }: {
  member: Member; week: WeekState; leader: boolean; pending: boolean; onCheer: () => void; onMessage: () => void;
}) {
  const r = rankProgress(member.points, week.habit_count);
  const sent = week.social?.sent.includes(member.user_id);
  return <div className="friend-profile">
    <RankCrest level={r.index} size={90} />
    <p className="small muted-2">{r.rank.name}{leader ? " · Leader" : ""}</p>
    <div className="tile-grid three">
      <div className="tile"><span className="tile-label">LP</span><strong className="tile-value">{r.lp}</strong></div>
      <div className="tile"><span className="tile-label">Today</span><strong className="tile-value">{member.today_points}/{week.habit_count}</strong></div>
      <div className="tile"><span className="tile-label">Active days</span><strong className="tile-value">{member.active_days}</strong></div>
    </div>
    {!member.is_me && <div className="flex gap-2 justify-center">
      <button type="button" className={`pill-btn ${sent ? "on" : ""}`} disabled={sent || pending} onClick={onCheer}><AppIcon name="hand" size={16} />{sent ? "High-five sent" : "High-five"}</button>
      <button type="button" className="pill-btn accent" onClick={onMessage}><AppIcon name="friends" size={16} />Message</button>
    </div>}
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
