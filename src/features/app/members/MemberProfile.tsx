"use client";

import { useMemo } from "react";
import { RankCrest } from "@/components/RankCrest";
import { AvatarButton } from "@/features/avatar/AvatarViewer";
import { rankProgress } from "@/features/progression/ranks";
import type { WeekState } from "@/features/progression/types";
import { useMemberStats } from "../stats/MemberHexagon";
import { pillarStates, type PillarState } from "../stats/pillars";
import type { Friend } from "../types";
import { AppIcon, Sheet, shortDate } from "../ui";

export type Person = { user_id: string; display_name: string };

/** One person, the same everywhere they can be tapped: League, Friends, chats and wins. */
export function MemberProfileSheet({ person, leagueId, week, leaderId, friend, canMessage, pending, onClose, onCheer, onMessage, onFull, onMe, onRemove }: {
  person: Person | null; leagueId: string; week: WeekState; leaderId: string; friend: Friend | null; canMessage: boolean; pending: boolean;
  onClose: () => void; onCheer: (id: string) => void; onMessage: (id: string) => void; onFull: (p: Person) => void; onMe: () => void;
  onRemove?: (p: Person) => void;
}) {
  const member = week.members.find((m) => m.user_id === person?.user_id) ?? null;
  const stats = useMemberStats(leagueId, member ? member.user_id : null);
  const states = useMemo(() => (stats?.stats ? pillarStates(stats.stats) : null), [stats]);
  if (!person) return null;
  const id = person.user_id, name = member?.display_name ?? person.display_name;
  const r = member ? rankProgress(member.points, week.habit_count) : null;
  const sent = week.social?.sent.includes(id);
  return <Sheet open onClose={onClose} title={name}>
    <div className="friend-profile">
      <AvatarButton name={name} seed={id} size={90} profile={false} badge={r ? <RankCrest level={r.index} size={40} /> : undefined} />
      <p className="small muted-2">{[r?.rank.name, id === leaderId && "Leader", member?.is_me ? "You" : friend ? `Friends since ${shortDate(friend.since)}` : !member && "You don't share a league anymore"].filter(Boolean).join(" · ")}</p>

      {member && r ? <>
        <div className="tile-grid three">
          <div className="tile"><span className="tile-label">LP</span><strong className="tile-value">{r.lp}</strong></div>
          <div className="tile"><span className="tile-label">Today</span><strong className="tile-value">{member.today_points}/{week.habit_count}</strong></div>
          <div className="tile"><span className="tile-label">Active days</span><strong className="tile-value">{member.active_days}</strong></div>
        </div>
        <div className="profile-climb"><p className="small">{r.next ? <><strong>{r.remaining} LP</strong> to {r.next.name}</> : "Top crest this week"}</p>
          <span className="progress" role="progressbar" aria-label={`Progress to ${r.next?.name ?? "a full week"}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(r.percent)}><span style={{ width: `${r.percent}%` }} /></span></div>
        {stats?.error === "stats_private"
          ? <p className="profile-lock small muted-2"><AppIcon name="lock" size={15} />{member.is_me ? "Your hexagon is private." : `${name} keeps their hexagon private.`}</p>
          : !stats?.error && <button type="button" className="profile-hex" onClick={() => onFull({ user_id: id, display_name: name })} aria-label={`${name}'s hexagon`}>
            {states ? <MiniHexagon states={states} /> : <span className="skeleton profile-hex-wait" aria-hidden />}
            <span className="min-w-0 text-left"><strong className="block">Hexagon</strong>
              <small className="muted-2">{states ? `Strongest: ${[...states].sort((a, b) => b.points - a.points)[0].pillar.name}` : "Loading…"}</small></span>
            <AppIcon name="chevron" size={16} /></button>}
      </> : friend && <div className="tile-grid two">
        <div className="tile"><span className="tile-label">Wins, last 7 days</span><strong className="tile-value">{friend.checkins_7d}</strong></div>
        <div className="tile"><span className="tile-label">Last win</span><strong className="tile-value">{friend.last_checkin ? shortDate(friend.last_checkin) : "—"}</strong></div>
      </div>}
      {friend && friend.leagues.length > 0 && <p className="small muted-2">In {friend.leagues.join(", ")}</p>}

      <div className="profile-actions">
        {member?.is_me ? <button type="button" className="btn-solid" onClick={onMe}><AppIcon name="profile" size={16} />Open your profile</button> : <>
          {canMessage && <button type="button" className="btn-solid" onClick={() => onMessage(id)}><AppIcon name="chat" size={16} />Message</button>}
          {member && <button type="button" className={`pill-btn ${sent ? "on" : ""}`} disabled={sent || pending} onClick={() => onCheer(id)}
            aria-label={sent ? `High-five sent to ${name}` : `High-five ${name}`}><AppIcon name="hand" size={16} />{sent ? "High-five sent" : "High-five"}</button>}
          {member && stats?.error !== "stats_private" && <button type="button" className="pill-btn" onClick={() => onFull({ user_id: id, display_name: name })}><AppIcon name="stats" size={16} />View full profile</button>}
        </>}
      </div>
      {onRemove && member && !member.is_me && <button type="button" className="text-btn danger-text" onClick={() => onRemove({ user_id: id, display_name: name })}><AppIcon name="userMinus" size={16} /> Remove from league</button>}
    </div>
  </Sheet>;
}

/** The six pillars at a glance: no labels, no touch targets. */
function MiniHexagon({ states }: { states: PillarState[] }) {
  const at = (i: number, k: number) => { const a = ((-90 + i * 60) * Math.PI) / 180; return `${32 + Math.cos(a) * 28 * k},${32 + Math.sin(a) * 28 * k}`; };
  const ring = (k: number) => states.map((_, i) => at(i, k)).join(" ");
  return <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden className="mini-hex">
    <polygon points={ring(1)} className="mini-ring" /><polygon points={ring(0.5)} className="mini-ring" />
    <polygon points={states.map((s, i) => at(i, Math.max(0.06, s.radius))).join(" ")} className="mini-shape" />
    {states.map((s, i) => { const [x, y] = at(i, Math.max(0.06, s.radius)).split(","); return <circle key={s.pillar.id} cx={x} cy={y} r="2.6" fill={s.pillar.color} />; })}
  </svg>;
}
