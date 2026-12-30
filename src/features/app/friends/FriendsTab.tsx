"use client";

import { InboxButton } from "../inbox/Inbox";
import { useState } from "react";
import { Avatar } from "@/features/avatar/Avatar";
import { sendCheer } from "@/features/progression/social-actions";
import type { SocialAction } from "@/features/progression/PlanCard";
import type { WeekState } from "@/features/progression/types";
import { AppIcon, Segmented, Sheet, shortDate, useDeviceState } from "../ui";
import type { Friend } from "../types";
import type { ChatSummary, ChatTarget } from "@/features/messages/types";
import { MemberHexagonSheet } from "../stats/MemberHexagon";

type View = "chats" | "add";

/** Clearly labelled sample people so Quick Add has something to show in local demo mode. */
const SAMPLE_PEOPLE = [
  { id: "sample-jordan", name: "Jordan", note: "Sample · runs every morning" },
  { id: "sample-priya", name: "Priya", note: "Sample · reading 20 books this year" },
  { id: "sample-mateo", name: "Mateo", note: "Sample · gym 4x a week" },
  { id: "sample-kai", name: "Kai", note: "Sample · learning guitar" },
];

export function FriendsTab({ leagueId, me, friends, week, today, inviteUrl, localDemo, socialPending, onSocial, chats, onOpenChat, unread, onInbox }: {
  leagueId: string; leagueName: string; me: { id: string; name: string }; friends: Friend[]; week: WeekState; today: string;
  inviteUrl: string | null; localDemo: boolean; socialPending: boolean; onSocial: SocialAction;
  chats: ChatSummary[]; onOpenChat: (t: ChatTarget) => void; unread: number; onInbox: () => void;
}) {
  const [view, setView] = useState<View>("chats");
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [added, setAdded] = useDeviceState<string[]>(`hl-added-${me.id}`, NONE);
  const [copied, setCopied] = useState(false);
  const [profile, setProfile] = useState<Friend | null>(null);
  const [hexFor, setHexFor] = useState<Friend | null>(null);
  const shown = friends.filter((f) => f.display_name.toLowerCase().includes(query.toLowerCase()));
  const suggestions = localDemo ? SAMPLE_PEOPLE.filter((p) => !added.includes(p.id)) : [];
  const inLeague = new Set(week.members.map((m) => m.user_id));
  const dmWith = new Map(chats.filter((c) => c.kind === "dm" && c.other_id).map((c) => [c.other_id!, c]));
  const leagueChats = chats.filter((c) => c.kind === "league" && c.title.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => Number(b.league_id === leagueId) - Number(a.league_id === leagueId));
  const lastAt = (c?: ChatSummary) => c?.last?.created_at ?? "";
  const people = [...shown].sort((a, b) => lastAt(dmWith.get(b.user_id)).localeCompare(lastAt(dmWith.get(a.user_id))));
  // DMs with people you no longer share a league with stay readable.
  const former = chats.filter((c) => c.kind === "dm" && c.other_id && !friends.some((f) => f.user_id === c.other_id)
    && c.title.toLowerCase().includes(query.toLowerCase()));

  function cheerButton(f: Friend) {
    if (!inLeague.has(f.user_id)) return null;
    const sent = week.social?.sent.includes(f.user_id);
    return <button type="button" className={`pill-btn ${sent ? "on" : ""}`} disabled={sent || socialPending}
      onClick={() => onSocial("cheer", () => sendCheer(leagueId, f.user_id))} aria-label={sent ? `High-five sent to ${f.display_name}` : `High-five ${f.display_name}`}>
      <AppIcon name="hand" size={16} />{sent ? "Sent" : "High-five"}
    </button>;
  }

  async function copyInvite() {
    if (!inviteUrl) return;
    try { await navigator.clipboard.writeText(inviteUrl); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* user can select the text */ }
  }

  return <div className="tab-page">
    <header className="tab-head">
      <div className="min-w-0"><p className="tab-kicker">{friends.length} {friends.length === 1 ? "friend" : "friends"}</p><h1 className="tab-title">Friends</h1></div>
      <div className="flex gap-1">
        <InboxButton unread={unread} onOpen={onInbox} />
        <button type="button" className="icon-btn" aria-label="Search friends" onClick={() => { setSearching((s) => !s); setView("chats"); }}><AppIcon name="search" /></button>
        <button type="button" className="icon-btn accent" aria-label="Add friends" onClick={() => setView("add")}><AppIcon name="plus" /></button>
      </div>
    </header>

    <Segmented label="Friends view" value={view} onChange={setView}
      options={[{ id: "chats", label: "Chats" }, { id: "add", label: "Quick Add", badge: suggestions.length || undefined }]} />

    {view === "chats" ? <>
      {searching && <input className="search" autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search friends" aria-label="Search friends" />}
      <ul className="chat-list">
        {leagueChats.map((c) => <ChatRow key={c.league_id} summary={c} name={c.title} seed={c.league_id!} status="League group chat" group
          onOpen={() => onOpenChat({ kind: "league", leagueId: c.league_id! })} />)}
        {people.map((f) => <ChatRow key={f.user_id} summary={dmWith.get(f.user_id)} name={f.display_name} seed={f.user_id}
          ring={f.last_checkin === today ? "var(--good)" : undefined}
          status={f.last_checkin === today ? "Checked in today" : f.last_checkin ? `Last win ${shortDate(f.last_checkin)}` : "No wins yet"}
          streak={f.checkins_7d} onOpen={() => onOpenChat({ kind: "dm", userId: f.user_id })} onLongPress={() => setProfile(f)} />)}
        {former.map((c) => <ChatRow key={c.conversation_id} summary={c} name={c.title} seed={c.other_id!} status="No shared league"
          onOpen={() => onOpenChat({ kind: "dm", userId: c.other_id! })} />)}
      </ul>
      {!friends.length && <div className="empty"><AppIcon name="users" size={28} /><p>Friends show up here once they join one of your leagues.</p>
        <button type="button" className="btn-solid" onClick={() => setView("add")}>Find friends</button></div>}
      {friends.length > 0 && <p className="hint">Tip: tap a friend&apos;s picture to see their profile.</p>}
    </> : <>
      <section className="panel add-me">
        <div className="add-code" aria-hidden><AppIcon name="sparkle" size={30} /></div>
        <div className="min-w-0 flex-1"><strong>Your add link</strong>
          <small>{inviteUrl ? "Anyone with it can join this league and become your friend." : "Ask your league leader for the invite link."}</small></div>
        {inviteUrl && <button type="button" className="pill-btn" onClick={copyInvite}><AppIcon name="link" size={16} />{copied ? "Copied" : "Copy"}</button>}
      </section>
      <label className="search-wrap"><AppIcon name="search" size={16} /><input className="search bare" placeholder="Add by username" aria-label="Add by username"
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} /></label>
      <p className="hint">Username search arrives with real accounts. For now, friends join through your link.</p>
      <h2 className="list-title">Quick Add</h2>
      {suggestions.length ? <ul className="person-list">{suggestions.map((p) => <li key={p.id}>
        <Avatar name={p.name} seed={p.id} size={46} />
        <span className="min-w-0 flex-1"><strong>{p.name}</strong><small>{p.note}</small></span>
        <button type="button" className="pill-btn accent" onClick={() => setAdded((a) => [...a, p.id])}><AppIcon name="plus" size={16} />Add</button>
      </li>)}</ul> : <p className="hint">{localDemo ? "You've added everyone. Nice." : "Suggestions appear as your friends invite more people."}</p>}
      {localDemo && added.length > 0 && <>
        <h2 className="list-title">Added (sample)</h2>
        <ul className="person-list">{SAMPLE_PEOPLE.filter((p) => added.includes(p.id)).map((p) => <li key={p.id}>
          <Avatar name={p.name} seed={p.id} size={40} /><span className="min-w-0 flex-1"><strong>{p.name}</strong><small>Request pending</small></span>
          <button type="button" className="text-btn" onClick={() => setAdded((a) => a.filter((x) => x !== p.id))}>Undo</button>
        </li>)}</ul>
      </>}
    </>}

    <Sheet open={!!profile} onClose={() => setProfile(null)} title={profile?.display_name ?? ""}>
      {profile && <div className="friend-profile">
        <Avatar name={profile.display_name} seed={profile.user_id} size={84} />
        <p className="small muted-2">Friends since {shortDate(profile.since)} · {profile.leagues.join(", ")}</p>
        <div className="tile-grid two">
          <div className="tile"><span className="tile-label">Wins, last 7 days</span><strong className="tile-value">{profile.checkins_7d}</strong></div>
          <div className="tile"><span className="tile-label">Last win</span><strong className="tile-value">{profile.last_checkin ? shortDate(profile.last_checkin) : "—"}</strong></div>
        </div>
        <div className="flex flex-wrap gap-2 justify-center">
          {inLeague.has(profile.user_id) && <button type="button" className="pill-btn" onClick={() => { setHexFor(profile); setProfile(null); }}><AppIcon name="stats" size={16} />View hexagon</button>}
          {cheerButton(profile)}
          <button type="button" className="pill-btn accent" onClick={() => { onOpenChat({ kind: "dm", userId: profile.user_id }); setProfile(null); }}><AppIcon name="friends" size={16} />Chat</button></div>
      </div>}
    </Sheet>
    <MemberHexagonSheet leagueId={leagueId} member={hexFor} onClose={() => setHexFor(null)} />
  </div>;
}
const NONE: string[] = [];

function ChatRow({ summary, name, seed, status, ring, streak, group, onOpen, onLongPress }: {
  summary?: ChatSummary; name: string; seed: string; status: string; ring?: string; streak?: number; group?: boolean;
  onOpen: () => void; onLongPress?: () => void;
}) {
  const last = summary?.last;
  const unread = summary?.unread ?? 0;
  const preview = !last ? status : last.hidden ? "Message from someone you blocked" : last.deleted ? "Message deleted"
    : `${last.mine ? "You: " : group ? `${last.sender_name}: ` : ""}${last.body}`;
  return <li className={`chat-row ${unread ? "unread" : ""}`}>
    <button type="button" className="chat-avatar" onClick={onLongPress ?? onOpen} aria-label={onLongPress ? `${name}'s profile` : `Open ${name}`}>
      {group ? <span className="group-badge"><AppIcon name="league" size={22} /></span> : <Avatar name={name} seed={seed} size={48} ring={ring} />}
    </button>
    <button type="button" className="chat-main" onClick={onOpen} aria-label={`${name}${unread ? `, ${unread} unread` : ""}: ${preview}`}>
      <strong className="truncate">{name}</strong>
      <small className="truncate">{preview}</small>
    </button>
    {unread ? <span className="chat-unread" aria-hidden>{unread > 99 ? "99+" : unread}</span>
      : streak ? <span className="streak" title="Wins in the last 7 days"><AppIcon name="flame" size={14} filled />{streak}</span> : null}
  </li>;
}
