"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RankCrest } from "@/components/RankCrest";
import { undoCheckin } from "@/features/checkin/actions";
import type { ReadyProof } from "@/features/media/prepare";
import { sendCheckin, type SendStage } from "@/features/media/upload";
import { AvatarViewerProvider } from "@/features/avatar/AvatarViewer";
import { AvatarContext, useAvatarStore } from "@/features/avatar/store";
import type { LeagueSnapshot } from "@/lib/league-snapshot";
import type { SocialAction } from "@/features/progression/PlanCard";
import { RANKS, rankProgress } from "@/features/progression/ranks";
import { reactToProof, setCaption, setRestDay, toggleEmoji } from "./actions";
import { getActivity, getChats, getLeagueSnapshot, getMyFriends, getMyStats, markActivitySeen, useNewest } from "./data";
import { Celebrate, type Burst } from "./Celebrate";
import { InboxSheet } from "./inbox/Inbox";
import { usePullToRefresh } from "./usePullToRefresh";
import { FriendsTab } from "./friends/FriendsTab";
import { LeagueTab, RemoveMember, type LeagueSpot } from "./league/LeagueTab";
import { MemberProfileSheet, type Person } from "./members/MemberProfile";
import { OpenProfileContext } from "./members/open-profile";
import { MemberHexagonSheet } from "./stats/MemberHexagon";
import { useWins } from "./wins/useWins";
import { useChatPings } from "@/features/messages/useChatLive";
import { ProfileTab } from "./profile/ProfileTab";
import { StatsTab } from "./stats/StatsTab";
import { pillarStates } from "./stats/pillars";
import { getGarden } from "@/features/garden/actions";
import { GardenBanner } from "@/features/garden/GardenBanner";
import type { Garden as GardenData } from "@/features/garden/types";
import { TasksTab } from "./tasks/TasksTab";
import { AppIcon, Sheet, type IconName } from "./ui";
import type { Activity, Friend, LeagueSummary, MyStats, TabId } from "./types";
import type { EmojiReaction, FeedItem } from "@/features/review/types";
import type { DayState } from "@/features/checkin/types";
import type { ChatSummary, ChatTarget } from "@/features/messages/types";
import { sendCheer } from "@/features/progression/social-actions";
import { ChatThread, type ChatMessage } from "./friends/ChatThread";

// The garden is its own download, fetched when someone first opens it.
const Garden = dynamic(() => import("@/features/garden/Garden"), { ssr: false, loading: () => <div className="garden" role="status" aria-label="Opening your garden" /> });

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
  invite: React.ReactNode; inviteUrl: string | null; localDemo: boolean; initialTab: TabId; leagueSpot?: LeagueSpot;
  initialGarden: GardenData | null; gardenOpen: boolean;
  /** Open this conversation on load (from a notification). */
  initialChat?: string | null;
  /** Open this league's group chat on load (old ?tab=chat links). */
  leagueChat?: boolean;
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
  const [chat, setChat] = useState<ChatTarget | null>(props.initialChat ? { kind: "conversation", id: props.initialChat }
    : props.leagueChat ? { kind: "league", leagueId } : null);
  const [chats, setChats] = useState<ChatSummary[]>([]);
  // A chat opened by a link waits for the browser: it lies over the page, which the server can't draw.
  const [inBrowser, setInBrowser] = useState(false);
  useEffect(() => setInBrowser(true), []);
  const [pendingReact, setPendingReact] = useState<string | null>(null);
  const [hexagonPublic, setHexagonPublic] = useState(props.initialStats.hexagon_public ?? true);
  const { avatars, merge: mergeAvatars, setOne: setAvatar } = useAvatarStore(props.initial.avatars);
  const [activity, setActivity] = useState<Activity | null>(null);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [burst, setBurst] = useState<Burst | null>(null);
  const [restBusy, setRestBusy] = useState(false);
  const [garden, setGarden] = useState(props.initialGarden);
  const [gardenOpen, setGardenOpen] = useState(props.gardenOpen);
  const pillars = useMemo(() => pillarStates(stats), [stats]);
  const busy = useRef(false);
  const revision = useRef(0);
  const openedHere = useRef(false), chatHere = useRef(false);
  const loadChatsNow = useRef<() => Promise<void>>(async () => {});
  const newestStats = useNewest(), newestFriends = useNewest(), newestActivity = useNewest(), newestChats = useNewest();
  /** Where to start in League; a new number goes there again. */
  const [leagueJump, setLeagueJump] = useState<{ spot?: LeagueSpot; n: number }>({ spot: props.leagueSpot, n: 0 });
  const [profileOf, setProfileOf] = useState<Person | null>(null);
  const [hexagonOf, setHexagonOf] = useState<Person | null>(null);
  const [removing, setRemoving] = useState<Person | null>(null);
  const openProfile = useCallback((user_id: string, display_name: string) => setProfileOf({ user_id, display_name }), []);
  const wins = useWins(leagueId, snapshot.feed);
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

  const loadStats = useCallback(async () => {
    const newest = newestStats();
    try { const r = await getMyStats(leagueId); if (r.ok && newest()) setStats(r.data); } catch { /* offline: keep what we have */ }
  }, [leagueId, newestStats]);
  /** A change made here: an older answer still on its way must not undo it. */
  const editStats = useCallback((s: MyStats) => { newestStats(); setStats(s); }, [newestStats]);
  const loadFriends = useCallback(async () => {
    const newest = newestFriends();
    try { const r = await getMyFriends(); if (r.ok && newest()) setFriends(r.data); } catch { /* offline */ }
  }, [newestFriends]);

  // The garden opens over Tasks, which stays as it was. It has its own history
  // entry, so the phone's back gesture closes it too.
  const openGarden = useCallback(() => {
    const url = new URL(window.location.href);
    url.searchParams.set("garden", "open");
    window.history.pushState(window.history.state, "", url);
    openedHere.current = true;
    setGardenOpen(true);
  }, []);
  const closeGarden = useCallback(() => {
    if (openedHere.current) { window.history.back(); return; }
    const url = new URL(window.location.href);
    url.searchParams.delete("garden");
    window.history.replaceState(window.history.state, "", url);
    setGardenOpen(false);
  }, []);
  useEffect(() => {
    const onPop = () => {
      openedHere.current = false; chatHere.current = false;
      const params = new URL(window.location.href).searchParams;
      setGardenOpen(params.get("garden") === "open");
      // Back out of a chat closes it; forward opens it again.
      const id = params.get("chat");
      setChat(id && id !== "open" ? { kind: "conversation", id } : null);
      if (!id) void loadChatsNow.current();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  // Back on Tasks: the little window shows what just happened in the garden.
  const wasOpen = useRef(gardenOpen);
  useEffect(() => {
    if (wasOpen.current && !gardenOpen) void getGarden(leagueId).then((r) => { if (r.ok) setGarden(r.data); }).catch(() => {});
    wasOpen.current = gardenOpen;
  }, [gardenOpen, leagueId]);

  // Keep the snapshot fresh (same cadence as before: 20s, focus, online).
  const refresh = useCallback(async () => {
    if (busy.current || document.visibilityState !== "visible") return;
    const startedAt = revision.current;
    try {
      const res = await getLeagueSnapshot(leagueId);
      if (res.ok && startedAt === revision.current) apply(res.data);
    } catch { /* offline: keep what we have */ }
  }, [leagueId, apply]);
  // Inbox: on load, every minute and when the app comes back to the front.
  const loadActivity = useCallback(async () => {
    if (document.visibilityState !== "visible") return;
    const newest = newestActivity();
    try { const r = await getActivity(); if (r.ok && newest()) setActivity(r.data); } catch { /* offline */ }
  }, [newestActivity]);
  useEffect(() => {
    void loadActivity();
    const timer = setInterval(loadActivity, 60_000);
    window.addEventListener("focus", loadActivity);
    return () => { clearInterval(timer); window.removeEventListener("focus", loadActivity); };
  }, [loadActivity]);
  // Chats: list with unread counts, refreshed every 20s, on focus and after a chat changes.
  const loadChats = useCallback(async () => {
    if (document.visibilityState !== "visible") return;
    const newest = newestChats();
    try { const r = await getChats(); if (r.ok && newest()) setChats(r.data); } catch { /* offline */ }
  }, [newestChats]);
  useEffect(() => {
    void loadChats();
    loadChatsNow.current = loadChats;
    // Local demo mode has no Realtime, so it looks more often.
    const timer = setInterval(loadChats, props.localDemo ? 4_000 : 20_000);
    window.addEventListener("focus", loadChats);
    window.addEventListener("online", loadChats);
    return () => { clearInterval(timer); window.removeEventListener("focus", loadChats); window.removeEventListener("online", loadChats); };
  }, [loadChats, props.localDemo]);
  useChatPings(chats.flatMap((c) => c.conversation_id ? [c.conversation_id] : []).slice(0, 20), loadChats, props.localDemo);
  /** Chats lie over the app and have their own history entry, so the phone's back gesture returns to the same spot. */
  const openChat = useCallback((target: ChatTarget) => {
    const known = target.kind === "conversation" ? target.id : chats.find((c) => target.kind === "league" ? c.kind === "league" && c.league_id === target.leagueId
      : c.kind === "dm" && c.other_id === target.userId)?.conversation_id;
    const url = new URL(window.location.href), already = url.searchParams.has("chat");
    url.searchParams.set("chat", known ?? "open");
    if (already) window.history.replaceState(window.history.state, "", url);
    else { window.history.pushState(window.history.state, "", url); chatHere.current = true; }
    setChat(target);
  }, [chats]);
  const chatUnread = chats.reduce((n, c) => n + c.unread, 0);
  const closeChat = useCallback(() => {
    if (chatHere.current) { window.history.back(); return; }
    setChat(null);
    const url = new URL(window.location.href);
    if (url.searchParams.has("chat")) { url.searchParams.delete("chat"); window.history.replaceState(window.history.state, "", url); }
    void loadChats();
  }, [loadChats]);

  function openInbox() {
    setInboxOpen(true);
    if (!activity) void loadActivity();
    if (activity?.unread) {
      newestActivity();
      setActivity((a) => a && { ...a, unread: 0 });
      void markActivitySeen().catch(() => {});
    }
  }
  function closeInbox() {
    setInboxOpen(false);
    setActivity((a) => a && { ...a, items: a.items.map((i) => ({ ...i, unread: false })) });
  }

  const { pull, refreshing } = usePullToRefresh(async () => {
    await Promise.all([refresh(), loadStats(), loadActivity(), tab === "friends" ? loadFriends() : null]);
  });

  useEffect(() => {
    const timer = setInterval(refresh, 20_000);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    return () => { clearInterval(timer); window.removeEventListener("focus", refresh); window.removeEventListener("online", refresh); };
  }, [refresh]);

  // Stats and friends refresh when their tab opens.
  useEffect(() => {
    if (tab === "stats") void loadStats();
    if (tab === "friends") void loadFriends();
  }, [tab, loadStats, loadFriends]);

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

  /** A check-in as the server now has it: new totals, confetti, maybe a new crest. */
  function celebrate(next: LeagueSnapshot, date: string) {
    const before = rankProgress(myPoints, week.habit_count);
    const after = rankProgress(next.week.members.find((m) => m.is_me)?.points ?? 0, next.week.habit_count);
    apply(next);
    const day = next.today.date === date ? next.today : next.today.grace;
    const perfect = !!day && day.habits.length > 0 && day.habits.every((h) => h.completed);
    const gained = after.lp - before.lp || 20;
    setBurst({ id: Date.now(), big: perfect });
    setToast({ text: perfect ? `Perfect day! +${gained} LP` : `+${gained} LP. Nice.`, tone: "good" });
    if (after.index > before.index) setPromotion(after.index);
    void loadStats();
  }

  async function checkIn(habitId: string, date: string, proof: ReadyProof, onStage: (s: SendStage) => void, signal: AbortSignal): Promise<string | null> {
    if (busy.current) return "Something else is still saving. Try again in a moment.";
    busy.current = true; revision.current += 1; setPendingId(habitId);
    try {
      const res = await sendCheckin(leagueId, habitId, proof, onStage, signal);
      if (res.ok) { celebrate(res.data, date); return null; }
      if (res.unsure) {
        // The answer got lost. Look whether it was saved before anyone sends it twice.
        const now = await getLeagueSnapshot(leagueId).catch(() => null);
        const day = now?.ok ? (now.data.today.date === date ? now.data.today : now.data.today.grace) : null;
        if (now?.ok && day?.habits.find((h) => h.habit_id === habitId)?.completed) { celebrate(now.data, date); return null; }
      }
      return res.error;
    } finally { busy.current = false; setPendingId(null); }
  }

  async function undo(habitId: string, date: string) {
    if (busy.current) return;
    busy.current = true; revision.current += 1; setPendingId(habitId);
    try {
      const res = await undoCheckin(leagueId, habitId, date);
      if (!res.ok) { setToast({ text: res.error, tone: "bad" }); return; }
      apply(res.data);
      setToast({ text: "Check-in removed.", tone: "good" });
      void loadStats();
    } catch {
      setToast({ text: "Couldn’t save right now. Check your connection.", tone: "bad" });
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

  /** A win wherever it is shown: the week's feed, and the gallery's own pages. */
  const findWin = (id: string) => snapshot.feed.find((f) => f.checkin_id === id) ?? wins.find(id);
  const patchWin = (id: string, change: Partial<FeedItem>) => {
    setSnapshot((s) => ({ ...s, feed: s.feed.map((f) => f.checkin_id === id ? { ...f, ...change } : f) }));
    wins.patch(id, change);
  };

  // Thumbs on photos: optimistic, then the server's counts.
  async function react(checkinId: string, vote: 1 | -1 | 0) {
    if (pendingReact) return;
    const patch = (reactions: FeedItem["reactions"]) => patchWin(checkinId, { reactions });
    const item = findWin(checkinId);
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

  // Emoji reactions: optimistic toggle, then the server's list.
  async function emoji(checkinId: string, e: string) {
    const item = findWin(checkinId);
    if (!item) return;
    const before = item.emojis ?? [];
    const had = before.find((x) => x.emoji === e && x.mine);
    const after: EmojiReaction[] = had
      ? before.map((x) => x.emoji === e ? { ...x, count: x.count - 1, mine: false, names: x.names.filter((n) => n !== me.name) } : x).filter((x) => x.count > 0)
      : before.some((x) => x.emoji === e)
        ? before.map((x) => x.emoji === e ? { ...x, count: x.count + 1, mine: true, names: [...x.names, me.name] } : x)
        : [...before, { emoji: e, count: 1, mine: true, names: [me.name] }];
    const patch = (emojis: EmojiReaction[]) => patchWin(checkinId, { emojis });
    revision.current += 1; patch(after);
    try {
      const res = await toggleEmoji(checkinId, e);
      if (res.ok) patch(res.data); else { patch(before); showError(res.error); }
    } catch { patch(before); showError("Couldn’t connect. Please try again."); }
  }

  async function caption(checkinId: string, text: string) {
    try {
      const res = await setCaption(checkinId, text);
      if (!res.ok) { showError(res.error); return false; }
      revision.current += 1;
      const fix = <D extends DayState>(d: D): D => ({ ...d, habits: d.habits.map((h) => h.checkin_id === checkinId ? { ...h, caption: res.data } : h) });
      setSnapshot((s) => ({ ...s, today: { ...fix(s.today), grace: s.today.grace && fix(s.today.grace) } }));
      patchWin(checkinId, { caption: res.data });
      return true;
    } catch { showError("Couldn’t connect. Please try again."); return false; }
  }

  async function rest(on: boolean) {
    setRestBusy(true);
    try {
      const res = await setRestDay(leagueId, snapshot.today.date, on);
      if (!res.ok) return showError(res.error);
      setStats((s) => ({ ...s, ...res.data }));
      setToast({ text: on ? "Rest day set. Your streak is safe." : "Rest day removed.", tone: "good" });
      void loadStats();
    } catch { showError("Couldn’t connect. Please try again."); } finally { setRestBusy(false); }
  }

  // What the open chat shows: title, subtitle, check-in lines for this league's chat, a high-five button for DMs.
  const chatView = (() => {
    if (!chat) return null;
    let t: ChatTarget = chat;
    if (t.kind === "conversation") {
      const id = t.id;
      const s = chats.find((c) => c.conversation_id === id);
      if (s?.kind === "league" && s.league_id) t = { kind: "league", leagueId: s.league_id };
      else if (s?.kind === "dm" && s.other_id) t = { kind: "dm", userId: s.other_id };
    }
    if (t.kind === "league") {
      const leagueChat = t.leagueId;
      const s = chats.find((c) => c.kind === "league" && c.league_id === leagueChat) ?? null;
      const here = leagueChat === leagueId;
      const extra: ChatMessage[] = here ? snapshot.feed.slice(0, 30).map((f) => ({
        id: `act-${f.checkin_id}`, from: "system", kind: "system", at: Date.parse(f.created_at),
        text: `${f.is_me ? "You" : f.display_name} checked in: ${f.habit_label}`, who: { id: f.user_id, name: f.display_name },
      })) : [];
      return { target: chat, title: s?.title ?? props.leagueName, subtitle: here ? `${week.members.length} members` : "League group chat",
        seed: leagueChat, group: true, summary: s, extra, action: null };
    }
    if (t.kind === "dm") {
      const userId = t.userId;
      const s = chats.find((c) => c.kind === "dm" && c.other_id === userId) ?? null;
      const f = friends.find((x) => x.user_id === userId);
      const name = f?.display_name ?? s?.title ?? "Chat";
      const inLeague = week.members.some((m) => m.user_id === userId);
      const sent = week.social?.sent.includes(userId);
      return { target: chat, title: name, subtitle: f?.leagues.join(" · ") ?? "No shared league", seed: userId, group: false, summary: s,
        extra: f?.last_checkin === snapshot.today.date
          ? [{ id: "today", from: "system", text: `${name} checked in today`, at: 0, kind: "system" as const, who: { id: userId, name } }] : [],
        action: inLeague ? <button type="button" className={`pill-btn ${sent ? "on" : ""}`} disabled={sent || socialPending}
          onClick={() => social("cheer", () => sendCheer(leagueId, userId))} aria-label={sent ? `High-five sent to ${name}` : `High-five ${name}`}>
          <AppIcon name="hand" size={16} />{sent ? "Sent" : "High-five"}</button> : null };
    }
    return { target: chat, title: "Chat", subtitle: "", seed: "chat", group: false, summary: null, extra: [], action: null };
  })();

  // Whether a message to them would go through; the server decides again when it's sent.
  const canMessage = (id: string) => week.members.some((m) => m.user_id === id) || friends.some((f) => f.user_id === id)
    || chats.some((c) => c.kind === "dm" && c.other_id === id);

  return <AvatarContext.Provider value={avatars}><OpenProfileContext.Provider value={openProfile}><AvatarViewerProvider><div className="app" data-tab={tab}>
    {(pull > 0 || refreshing) && <div className="pull-indicator" role="status" aria-label={refreshing ? "Refreshing" : undefined}
      style={{ transform: `translateY(${refreshing ? 14 : Math.min(1, pull) * 14}px)`, opacity: refreshing ? 1 : Math.min(1, pull) }}>
      <span className={refreshing ? "spin" : ""} style={refreshing ? undefined : { transform: `rotate(${pull * 300}deg)` }}><AppIcon name="rotate" size={18} /></span>
    </div>}
    <Celebrate burst={burst} />
    <InboxSheet open={inboxOpen} activity={activity} onClose={closeInbox} leagueId={leagueId}
      onGo={(next, spot) => { closeInbox(); go(next); setLeagueJump((j) => ({ spot, n: j.n + 1 })); }} />
    <div className="app-body">
      {tab === "tasks" && <TasksTab leagueId={leagueId} today={snapshot.today} week={week} feed={snapshot.feed} urls={snapshot.urls}
        timeZone={props.timeZone} pendingId={pendingId} socialPending={socialPending} localDemo={props.localDemo} onUndo={undo} onCheckIn={checkIn} wins={wins} onSocial={social}
        rest={{ today: !!stats.rest_today, left: stats.rest_left ?? 2 }} restBusy={restBusy} onRest={rest} onCaption={caption}
        unread={activity?.unread ?? 0} onInbox={openInbox}
        garden={<GardenBanner states={pillars} garden={garden} onOpen={openGarden} />} />}
      {tab === "friends" && <FriendsTab leagueId={leagueId} leagueName={props.leagueName} me={me} friends={friends}
        today={snapshot.today.date} inviteUrl={props.inviteUrl} localDemo={props.localDemo}
        chats={chats} onOpenChat={openChat} unread={activity?.unread ?? 0} onInbox={openInbox} />}
      {tab === "league" && <LeagueTab key={leagueJump.n} leagueId={leagueId} leagueName={props.leagueName} timeZone={props.timeZone} createdBy={props.createdBy}
        me={me} week={week} leagues={props.leagues} invite={props.invite} wins={wins} spot={leagueJump.spot}
        unread={chats.find((c) => c.kind === "league" && c.league_id === leagueId)?.unread ?? 0} onChat={() => openChat({ kind: "league", leagueId })}
        onReact={react} onEmoji={emoji} pendingReact={pendingReact} habits={snapshot.today.habits} />}
      {tab === "stats" && <StatsTab leagueId={leagueId} today={snapshot.today.date} stats={stats} week={week} onStats={editStats} onError={showError} />}
      {tab === "profile" && <ProfileTab me={me} week={week} leagues={props.leagues} currentLeague={leagueId}
        hexagonPublic={hexagonPublic} onHexagonPublic={setHexagonPublic}
        onPicture={(picture) => { revision.current += 1; setAvatar(me.id, picture); }} onError={showError} />}
    </div>

    {gardenOpen && <Garden leagueId={leagueId} stats={stats} onStats={editStats} initial={garden} onGarden={setGarden} onClose={closeGarden}
      localDemo={props.localDemo} />}
    {inBrowser && chatView && <ChatThread key={JSON.stringify(chatView.target)} target={chatView.target} title={chatView.title} subtitle={chatView.subtitle}
      seed={chatView.seed} group={chatView.group} summary={chatView.summary} localDemo={props.localDemo} extra={chatView.extra}
      action={chatView.action} onClose={closeChat} onChanged={loadChats} />}

    <div className="toast-area" aria-live="polite">
      {toast && <p className={`toast ${toast.tone}`} role={toast.tone === "bad" ? "alert" : "status"}>{toast.text}</p>}
      {promotion !== null && <div className="promo" role="status"><RankCrest level={promotion} size={56} />
        <div><small>Promoted!</small><strong>{RANKS[promotion].name}</strong></div></div>}
    </div>

    <nav className="bottom-nav" aria-label="App sections">
      {TABS.map((t) => <button key={t.id} type="button" className={`nav-item ${t.id === "tasks" ? "nav-center" : ""} ${tab === t.id ? "on" : ""}`}
        aria-current={tab === t.id ? "page" : undefined} onClick={() => go(t.id)}>
        <span className="nav-icon"><AppIcon name={t.icon} size={t.id === "tasks" ? 28 : 23} filled={tab === t.id && t.id !== "tasks"} />
          {t.id === "tasks" && left > 0 && <span className="nav-badge" aria-label={`${left} left today`}>{left}</span>}
          {t.id === "friends" && chatUnread > 0 && <span className="nav-badge" aria-label={`${chatUnread} new in chats`}>{chatUnread > 9 ? "9+" : chatUnread}</span>}</span>
        <span className="nav-label">{t.label}</span>
      </button>)}
    </nav>

    <MemberProfileSheet person={profileOf} leagueId={leagueId} week={week} leaderId={props.createdBy} pending={socialPending}
      friend={friends.find((f) => f.user_id === profileOf?.user_id) ?? null} canMessage={!!profileOf && canMessage(profileOf.user_id)}
      onClose={() => setProfileOf(null)} onCheer={(id) => void social("cheer", () => sendCheer(leagueId, id))}
      onMessage={(userId) => { setProfileOf(null); openChat({ kind: "dm", userId }); }}
      onFull={(p) => { setProfileOf(null); setHexagonOf(p); }}
      onMe={() => { setProfileOf(null); if (chat) closeChat(); go("profile"); }}
      onRemove={props.createdBy === me.id ? (p) => { setProfileOf(null); setRemoving(p); } : undefined} />
    <MemberHexagonSheet leagueId={leagueId} member={hexagonOf} onClose={() => setHexagonOf(null)} />
    <Sheet open={!!removing} onClose={() => setRemoving(null)} title={`Remove ${removing?.display_name ?? ""}?`}>
      {removing && <RemoveMember leagueId={leagueId} member={removing} onDone={() => setRemoving(null)} />}
    </Sheet>
  </div></AvatarViewerProvider></OpenProfileContext.Provider></AvatarContext.Provider>;
}
