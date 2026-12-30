"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RankCrest } from "@/components/RankCrest";
import { submitCheckin, undoCheckin } from "@/features/checkin/actions";
import { prepareProof, ProofError, proofFormData } from "@/features/checkin/photo";
import { AvatarContext, useAvatarStore } from "@/features/avatar/store";
import { getLeagueSnapshot, type LeagueSnapshot } from "@/features/progression/actions";
import type { SocialAction } from "@/features/progression/PlanCard";
import { RANKS, rankProgress } from "@/features/progression/ranks";
import { friendlyError } from "@/lib/result";
import { getMyFriends, getMyStats, reactToProof } from "./actions";
import { FriendsTab } from "./friends/FriendsTab";
import { LeagueTab, type LeagueView } from "./league/LeagueTab";
import { ProfileTab } from "./profile/ProfileTab";
import { StatsTab } from "./stats/StatsTab";
import { TasksTab } from "./tasks/TasksTab";
import { AppIcon, type IconName } from "./ui";
import type { Friend, LeagueSummary, MyStats, TabId } from "./types";

const TABS: { id: TabId; label: string; icon: IconName }[] = [
  { id: "friends", label: "Friends", icon: "friends" },
  { id: "league", label: "League", icon: "league" },
  { id: "tasks", label: "Tasks", icon: "tasks" },
  { id: "stats", label: "Stats", icon: "stats" },
  { id: "profile", label: "Profile", icon: "profile" },
];

export function AppShell(props: {
  leagueId: string; leagueName: string; timeZone: string; createdBy: string; me: { id: string; name: string };
  initial: LeagueSnapshot; initialStats: MyStats; initialFriends: Friend[]; leagues: LeagueSummary[];
  invite: React.ReactNode; inviteUrl: string | null; localDemo: boolean; initialTab: TabId; initialLeagueView?: LeagueView;
}) {
  const { leagueId, me } = props;
  const [tab, setTab] = useState<TabId>(props.initialTab);
  const [snapshot, setSnapshot] = useState(props.initial);
  const [stats, setStats] = useState(props.initialStats);
  const [friends, setFriends] = useState(props.initialFriends);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [socialPending, setSocialPending] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone: "good" | "bad" } | null>(null);
  const [promotion, setPromotion] = useState<number | null>(null);
  const [openChat, setOpenChat] = useState<string | null>(null);
  const [pendingReact, setPendingReact] = useState<string | null>(null);
  const [hexagonPublic, setHexagonPublic] = useState(props.initialStats.hexagon_public ?? true);
  const { avatars, merge: mergeAvatars, setOne: setAvatar } = useAvatarStore(props.initial.avatars);
  const busy = useRef(false);
  const revision = useRef(0);
  const week = snapshot.week;
  const myPoints = week.members.find((m) => m.is_me)?.points ?? 0;
  const left = snapshot.today.habits.filter((h) => !h.completed).length;

  /** Show a snapshot from the server, pictures included. */
  const apply = useCallback((next: LeagueSnapshot) => { setSnapshot(next); mergeAvatars(next.avatars); }, [mergeAvatars]);
  useEffect(() => { if (!busy.current) apply(props.initial); }, [props.initial, apply]);

  const go = useCallback((next: TabId) => {
    setTab(next);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next);
    window.history.replaceState(window.history.state, "", url);
    window.scrollTo({ top: 0 });
  }, []);

  // Keep the snapshot fresh (same cadence as before: 20s, focus, online).
  const refresh = useCallback(async () => {
    if (busy.current || document.visibilityState !== "visible") return;
    const startedAt = revision.current;
    try {
      const res = await getLeagueSnapshot(leagueId);
      if (res.ok && startedAt === revision.current) apply(res.data);
    } catch { /* offline: keep what we have */ }
  }, [leagueId, apply]);
  useEffect(() => {
    const timer = setInterval(refresh, 20_000);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    return () => { clearInterval(timer); window.removeEventListener("focus", refresh); window.removeEventListener("online", refresh); };
  }, [refresh]);

  // Stats and friends refresh when their tab opens.
  useEffect(() => {
    if (tab === "stats") void getMyStats(leagueId).then((r) => { if (r.ok) setStats(r.data); }).catch(() => {});
    if (tab === "friends") void getMyFriends().then((r) => { if (r.ok) setFriends(r.data); }).catch(() => {});
  }, [tab, leagueId]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (promotion === null) return;
    const t = setTimeout(() => setPromotion(null), 6000);
    return () => clearTimeout(t);
  }, [promotion]);

  async function toggle(habitId: string, date: string, file?: File) {
    if (busy.current) return;
    busy.current = true; revision.current += 1; setPendingId(habitId);
    try {
      const res = file
        ? await submitCheckin(proofFormData(await prepareProof(file), { league_id: leagueId, habit_id: habitId }))
        : await undoCheckin(leagueId, habitId, date);
      if (!res.ok) { setToast({ text: res.error, tone: "bad" }); return; }
      const before = rankProgress(myPoints, week.habit_count);
      const after = rankProgress(res.data.week.members.find((m) => m.is_me)?.points ?? 0, res.data.week.habit_count);
      apply(res.data);
      setToast({ text: file ? `+${after.lp - before.lp || 20} LP. Nice.` : "Check-in removed.", tone: "good" });
      if (file && after.index > before.index) setPromotion(after.index);
      void getMyStats(leagueId).then((r) => { if (r.ok) setStats(r.data); }).catch(() => {});
    } catch (e) {
      setToast({ text: e instanceof ProofError ? friendlyError(e.message) : "Couldn’t save right now. Check your connection.", tone: "bad" });
    } finally { busy.current = false; setPendingId(null); }
  }

  const social: SocialAction = async (key, work) => {
    if (busy.current) return;
    busy.current = true; revision.current += 1; setSocialPending(true);
    try {
      const res = await work();
      if (res.ok) {
        setSnapshot((s) => ({ ...s, week: { ...s.week, social: res.data } }));
        setToast({ text: key === "cheer" ? "High-five sent!" : "Plan updated.", tone: "good" });
      } else setToast({ text: res.error, tone: "bad" });
    } catch { setToast({ text: "Couldn’t connect. Please try again.", tone: "bad" }); }
    finally { busy.current = false; setSocialPending(false); }
  };

  // Thumbs on photos: optimistic, then the server's counts.
  async function react(checkinId: string, vote: 1 | -1 | 0) {
    if (pendingReact) return;
    const patch = (r: (typeof snapshot.feed)[number]["reactions"]) =>
      setSnapshot((s) => ({ ...s, feed: s.feed.map((f) => f.checkin_id === checkinId ? { ...f, reactions: r } : f) }));
    const item = snapshot.feed.find((f) => f.checkin_id === checkinId);
    if (!item) return;
    const before = item.reactions ?? { up: 0, down: 0, mine: null };
    const after = { ...before };
    if (before.mine === 1) after.up -= 1;
    if (before.mine === -1) after.down -= 1;
    if (vote === 1) after.up += 1;
    if (vote === -1) after.down += 1;
    after.mine = vote === 0 ? null : vote;
    revision.current += 1; setPendingReact(checkinId); patch(after);
    try {
      const res = await reactToProof(checkinId, vote);
      if (res.ok) patch(res.data); else { patch(before); setToast({ text: res.error, tone: "bad" }); }
    } catch { patch(before); setToast({ text: "Couldn’t connect. Please try again.", tone: "bad" }); }
    finally { setPendingReact(null); }
  }
  const showError = (text: string) => setToast({ text, tone: "bad" });

  return <AvatarContext.Provider value={avatars}><div className="app" data-tab={tab}>
    <div className="app-body">
      {tab === "tasks" && <TasksTab leagueId={leagueId} today={snapshot.today} week={week} feed={snapshot.feed} urls={snapshot.urls}
        timeZone={props.timeZone} pendingId={pendingId} socialPending={socialPending} localDemo={props.localDemo} onToggle={toggle} onSocial={social} />}
      {tab === "friends" && <FriendsTab leagueId={leagueId} leagueName={props.leagueName} me={me} friends={friends} week={week}
        today={snapshot.today.date} inviteUrl={props.inviteUrl} localDemo={props.localDemo} socialPending={socialPending} onSocial={social}
        openChat={openChat} setOpenChat={setOpenChat} />}
      {tab === "league" && <LeagueTab leagueId={leagueId} leagueName={props.leagueName} timeZone={props.timeZone} createdBy={props.createdBy}
        me={me} week={week} feed={snapshot.feed} urls={snapshot.urls} today={snapshot.today.date} leagues={props.leagues} invite={props.invite}
        socialPending={socialPending} onSocial={social} onMessage={(id) => { setOpenChat(id); go("friends"); }}
        onReact={react} pendingReact={pendingReact} initialView={props.initialLeagueView} />}
      {tab === "stats" && <StatsTab stats={stats} week={week} onStats={setStats} onError={showError} />}
      {tab === "profile" && <ProfileTab me={me} week={week} leagues={props.leagues} currentLeague={leagueId}
        hexagonPublic={hexagonPublic} onHexagonPublic={setHexagonPublic}
        onPicture={(picture) => { revision.current += 1; setAvatar(me.id, picture); }} onError={showError} />}
    </div>

    <div className="toast-area" aria-live="polite">
      {toast && <p className={`toast ${toast.tone}`} role={toast.tone === "bad" ? "alert" : "status"}>{toast.text}</p>}
      {promotion !== null && <div className="promo" role="status"><RankCrest level={promotion} size={56} />
        <div><small>Promoted!</small><strong>{RANKS[promotion].name}</strong></div></div>}
    </div>

    <nav className="bottom-nav" aria-label="App sections">
      {TABS.map((t) => <button key={t.id} type="button" className={`nav-item ${t.id === "tasks" ? "nav-center" : ""} ${tab === t.id ? "on" : ""}`}
        aria-current={tab === t.id ? "page" : undefined} onClick={() => go(t.id)}>
        <span className="nav-icon"><AppIcon name={t.icon} size={t.id === "tasks" ? 28 : 23} filled={tab === t.id && t.id !== "tasks"} />
          {t.id === "tasks" && left > 0 && <span className="nav-badge" aria-label={`${left} left today`}>{left}</span>}</span>
        <span className="nav-label">{t.label}</span>
      </button>)}
    </nav>
  </div></AvatarContext.Provider>;
}
