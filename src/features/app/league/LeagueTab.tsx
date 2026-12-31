"use client";

import { BusyButton } from "@/components/BusyButton";
import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { LinkBusy, useNavigationBusy } from "@/components/LinkBusy";
import { useRouter } from "next/navigation";
import { RankCrest } from "@/components/RankCrest";
import { Avatar } from "@/features/avatar/Avatar";
import { AvatarButton } from "@/features/avatar/AvatarViewer";
import { LP_PER_CHECKIN, RANKS, rankProgress } from "@/features/progression/ranks";
import type { WeekState } from "@/features/progression/types";
import { AppIcon, Segmented, Sheet, UnreadBadge, useNow } from "../ui";
import { deleteLeague, leaveLeague, removeMember, transferLeague } from "../actions";
import { EditLeague } from "./EditLeague";
import type { DayHabit } from "@/features/checkin/types";
import type { EmojiFn, ReactFn } from "../wins/reactions";
import type { Wins } from "../wins/useWins";
import { WinsGallery } from "../wins/WinsGallery";
import type { LeagueSummary } from "../types";
import { MembersSection } from "./Overview";

export type LeagueView = "overview" | "ranks";
/** Where to land inside League. Old links still say "wins". */
export type LeagueSpot = "wins" | undefined;
type Member = WeekState["members"][number];

export function LeagueTab({ leagueId, leagueName, timeZone, createdBy, me, week, leagues, invite,
  onReact, onEmoji, pendingReact, habits, unread, onChat, wins, spot }: {
  leagueId: string; leagueName: string; timeZone: string; createdBy: string; me: { id: string; name: string };
  week: WeekState; leagues: LeagueSummary[]; invite: React.ReactNode;
  onReact: ReactFn; onEmoji: EmojiFn; pendingReact: string | null; habits: DayHabit[];
  /** Messages in this league's chat you haven't seen. */
  unread: number; onChat: () => void; wins: Wins; spot?: LeagueSpot;
}) {
  const [view, setView] = useState<LeagueView>("overview");
  const [sheet, setSheet] = useState<"menu" | "invite" | "manage" | "leave" | null>(null);
  const isHost = createdBy === me.id;
  const now = useNow();
  const members = [...week.members].sort((a, b) => b.points - a.points);
  const people = [...members.filter((m) => m.is_me), ...members.filter((m) => !m.is_me)];
  const leagueLp = members.reduce((n, m) => n + m.points * LP_PER_CHECKIN, 0);
  const crest = Math.round(members.reduce((n, m) => n + rankProgress(m.points, week.habit_count).index, 0) / Math.max(1, members.length));
  const shared = week.days.filter((d) => d.participants >= 2).length;
  const doneToday = members.filter((m) => m.today_points > 0).length;
  const msLeft = now === null ? null : Date.parse(week.resets_at) - now;
  const resetIn = msLeft === null ? "" : msLeft > 86_400_000 ? `${Math.floor(msLeft / 86_400_000)}d ${Math.floor((msLeft % 86_400_000) / 3_600_000)}h` : `${Math.max(0, Math.floor(msLeft / 3_600_000))}h`;
  // Sent here to look at the wins (a reaction, an old link): start there.
  useEffect(() => { if (spot === "wins") document.getElementById("wins")?.scrollIntoView({ block: "start" }); }, [spot]);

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
      <div className="clan-actions">
        <button type="button" className="clan-chat" onClick={onChat} aria-label={unread ? `Chat, ${unread} unread` : "Chat"}>
          <AppIcon name="chat" size={18} />Chat<UnreadBadge count={unread} /></button>
        {isHost && <button type="button" className="btn-solid" onClick={() => setSheet("invite")}><AppIcon name="plus" size={16} />Invite</button>}
      </div>
    </section>

    <Segmented label="League view" value={view} onChange={setView} options={[{ id: "overview", label: "Overview" }, { id: "ranks", label: "Ranks" }]} />

    {view === "overview" && <>
      <MembersSection week={week} leaderId={createdBy} />
      <WinsGallery people={people} wins={wins} onReact={onReact} onEmoji={onEmoji} pendingReact={pendingReact} />
    </>}

    {view === "ranks" && <section className="panel">
      <h2 className="panel-title">Crest ladder</h2>
      <p className="small muted-2 mb-2">Each check-in is {LP_PER_CHECKIN} LP. Crests reset to Seedling every Monday; your history stays.</p>
      <ol className="ladder">{[...RANKS.keys()].reverse().map((i) => {
        const here = members.filter((m) => rankProgress(m.points, week.habit_count).index === i);
        return <li key={i} className={here.length ? "lit" : ""}>
          <RankCrest level={i} size={44} />
          <span className="min-w-0 flex-1"><strong>{RANKS[i].name}</strong><small>{RANKS[i].days * week.habit_count * LP_PER_CHECKIN} LP</small></span>
          <span className="ladder-who">{here.map((m) => <AvatarButton key={m.user_id} name={m.display_name} seed={m.user_id} size={30} />)}</span>
        </li>;
      })}</ol>
    </section>}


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
  </div>;
}

function LeagueMenu({ current, leagues }: { current: string; leagues: LeagueSummary[] }) {
  const router = useRouter();
  const [joining, startJoin] = useTransition();
  useNavigationBusy(joining);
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
      startJoin(() => router.push(`/invite/${token}`));
    }}>
      <input className="search" value={link} onChange={(e) => { setLink(e.target.value); setError(null); }} placeholder="https://…/invite/…" aria-label="Invite link" />
      <BusyButton busy={joining} label="Joining…" type="submit" className="pill-btn accent" disabled={joining}>Join</BusyButton>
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
export function RemoveMember({ leagueId, member, onDone }: { leagueId: string; member: { user_id: string; display_name: string }; onDone: () => void }) {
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
