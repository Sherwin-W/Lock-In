"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AvatarButton } from "@/features/avatar/AvatarViewer";
import { useOpenProfile } from "../members/open-profile";
import { blockUser, deleteMessage, openChat, reportMessage, sendMessage } from "@/features/messages/actions";
import { fetchMessages, markChatRead, useNewest } from "../data";
import type { ChatSummary, ChatTarget, Message } from "@/features/messages/types";
import { useChatLive } from "@/features/messages/useChatLive";
import { AppIcon, Overlay, Sheet } from "../ui";

/** A line from the app itself (e.g. a check-in) shown between messages. */
export type ChatMessage = { id: string; from: string; name?: string; text: string; at: number; kind?: "system";
  who?: { id: string; name: string };
};

const REASONS = ["Spam", "Rude or hurtful", "Inappropriate", "Something else"];
const chatKey = (t: ChatTarget) => t.kind === "league" ? `l:${t.leagueId}` : t.kind === "dm" ? `d:${t.userId}` : `c:${t.id}`;
const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** Merges a fresh page into what's loaded, newest wins, oldest first. */
function merge(current: Message[], fresh: Message[]) {
  const byId = new Map(current.filter((m) => !m.pending).map((m) => [m.id, m]));
  // A refresh can bring back a message we're still sending: the real copy replaces the pending one.
  const arrived = fresh.filter((m) => m.mine && !byId.has(m.id));
  for (const m of fresh) byId.set(m.id, m);
  const pending = current.filter((m) => m.pending && !arrived.some((a) => a.body === m.body));
  return [...byId.values()].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)).concat(pending);
}

export function ChatThread({ target, title, subtitle, seed, group = false, summary, localDemo, extra = [], action, onClose, onChanged }: {
  target: ChatTarget; title: string; subtitle: string; seed: string; group?: boolean; summary?: ChatSummary | null; localDemo: boolean;
  extra?: ChatMessage[]; action?: React.ReactNode; onClose: () => void; onChanged: () => void;
}) {
  // Known from the chat list when it exists already, so messages load right away.
  const [convId, setConvId] = useState<string | null>(summary?.conversation_id ?? null);
  const newest = useNewest();
  const openProfile = useOpenProfile();
  const [messages, setMessages] = useState<Message[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [picked, setPicked] = useState<Message | null>(null);
  const [reporting, setReporting] = useState<Message | null>(null);
  const [menu, setMenu] = useState(false);
  const [blocked, setBlocked] = useState(!!summary?.blocked);
  const [notice, setNotice] = useState<string | null>(null);
  const atBottom = useRef(true);
  const first = useRef(false);
  const body = useRef<HTMLDivElement>(null);
  const otherId = target.kind === "dm" ? target.userId : summary?.other_id ?? null;
  const canSend = group || (summary ? summary.can_send && !blocked : !blocked);

  // Open (or create) the conversation, then load the latest messages.
  useEffect(() => {
    if (convId) return;
    let live = true;
    void openChat(target).then((r) => {
      if (!live) return;
      if (r.ok) setConvId(r.data); else { setError(r.error); setLoaded(true); }
    }).catch(() => { if (live) { setError("Couldn't connect. Check your connection."); setLoaded(true); } });
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- open once per chat
  }, [chatKey(target)]);

  const refresh = useCallback(async () => {
    if (!convId) return;
    try {
      const current = newest();
      const r = await fetchMessages(convId);
      if (!current()) return;
      if (!r.ok) { setError(r.error); return; }
      if (!first.current) { first.current = true; setHasMore(r.data.has_more); }
      setMessages((m) => merge(m, r.data.messages));
      setError(null);
    } catch { /* offline: try again on the next ping */ } finally { setLoaded(true); }
  }, [convId, newest]);
  useEffect(() => { void refresh(); }, [refresh]);
  useChatLive(convId, refresh, localDemo);

  async function loadOlder() {
    if (!convId || !messages.length) return;
    const r = await fetchMessages(convId, messages[0].created_at).catch(() => null);
    if (!r) { setError("Couldn't connect. Please try again."); return; }
    if (r.ok) { setMessages((m) => merge(m, r.data.messages)); setHasMore(r.data.has_more); atBottom.current = false; }
  }

  // Read means seen: the newest message has to be on screen, in a chat that is
  // actually in front. Reading further up leaves newer ones unread.
  const lastId = messages.findLast((m) => !m.pending)?.id ?? null;
  const readTo = useRef<string | null>(null);
  const [below, setBelow] = useState(false);
  const seen = useCallback(() => {
    if (!convId || !lastId) return;
    if (!atBottom.current || document.visibilityState !== "visible") { if (readTo.current && readTo.current !== lastId) setBelow(true); return; }
    setBelow(false);
    if (readTo.current === lastId) return;
    const before = readTo.current;
    readTo.current = lastId;
    void markChatRead(convId, lastId).then((r) => { if (r.ok) onChanged(); else if (readTo.current === lastId) readTo.current = before; })
      .catch(() => { if (readTo.current === lastId) readTo.current = before; });
  }, [convId, lastId, onChanged]);
  useEffect(() => {
    document.addEventListener("visibilitychange", seen);
    window.addEventListener("focus", seen);
    return () => { document.removeEventListener("visibilitychange", seen); window.removeEventListener("focus", seen); };
  }, [seen]);

  type Row = { at: number; sys?: ChatMessage; msg?: Message; hiddenCount?: number; key?: string };
  const sorted: Row[] = [...extra.map((e) => ({ at: e.at, sys: e })), ...messages.map((m) => ({ at: Date.parse(m.created_at), msg: m }))]
    .sort((a, b) => a.at - b.at);
  // Runs of messages from someone you blocked collapse into one line.
  const all = sorted.reduce<Row[]>((rows, r) => {
    const prev = rows[rows.length - 1];
    if (r.msg?.hidden) {
      if (prev?.hiddenCount) prev.hiddenCount += 1;
      else rows.push({ at: r.at, hiddenCount: 1, key: `hidden-${r.msg.id}` });
    } else rows.push(r);
    return rows;
  }, []);
  useEffect(() => { if (atBottom.current && body.current) body.current.scrollTop = body.current.scrollHeight; seen(); }, [all.length, seen]);
  // The keyboard makes the chat shorter: stay with the newest message.
  useEffect(() => {
    const el = body.current;
    if (!el) return;
    const watch = new ResizeObserver(() => { if (atBottom.current) el.scrollTop = el.scrollHeight; });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector(".sheet-backdrop")) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function send(text: string) {
    const t = text.trim();
    if (!t || !convId) return;
    const temp: Message = { id: `pending-${crypto.randomUUID()}`, sender_id: "me", sender_name: "You", body: t.slice(0, 1000),
      created_at: new Date().toISOString(), deleted: false, mine: true, hidden: false, pending: true };
    atBottom.current = true;
    setMessages((m) => [...m, temp]); setDraft(""); setError(null);
    try {
      const r = await sendMessage(convId, t);
      setMessages((m) => r.ok ? merge(m.filter((x) => x.id !== temp.id), [r.data]) : m.filter((x) => x.id !== temp.id));
      if (!r.ok) { setError(r.error); setDraft(t); } else onChanged();
    } catch {
      setMessages((m) => m.filter((x) => x.id !== temp.id)); setDraft(t); setError("Couldn't send. Check your connection.");
    }
  }

  async function remove(m: Message) {
    setPicked(null);
    const r = await deleteMessage(m.id).catch(() => null);
    newest(); // an older refresh must not bring it back
    if (r?.ok) setMessages((list) => list.map((x) => x.id === m.id ? { ...x, body: null, deleted: true } : x));
    else setError(r ? (r.ok ? null : r.error) : "Couldn't connect. Please try again.");
  }

  async function report(m: Message, reason: string) {
    setReporting(null);
    const r = await reportMessage(m.id, reason).catch(() => null);
    setNotice(r?.ok ? "Thanks. We'll take a look." : "Couldn't send the report. Please try again.");
  }

  async function toggleBlock() {
    if (!otherId) return;
    setMenu(false);
    const next = !blocked;
    const r = await blockUser(otherId, next).catch(() => null);
    if (r?.ok) { setBlocked(next); setNotice(next ? `You blocked ${title}. They can't message you.` : `You unblocked ${title}.`); onChanged(); void refresh(); }
    else setError("Couldn't connect. Please try again.");
  }

  const why = blocked ? `You blocked ${title}. Unblock to send messages.`
    : summary && !summary.can_send ? (summary.shares_league ? `You can't message ${title} right now.`
      : `You can only message people who share a league with you. You and ${title} don't anymore.`) : null;

  return <Overlay><div className="chat-screen" role="dialog" aria-modal="true" aria-label={`Chat with ${title}`}>
    <header className="chat-head">
      <button type="button" className="icon-btn" onClick={onClose} aria-label="Back"><AppIcon name="back" /></button>
      {group ? <span className="group-badge small"><AppIcon name="league" size={18} /></span> : <AvatarButton name={title} seed={seed} size={38} />}
      {!group && otherId && openProfile
        ? <button type="button" className="chat-who" onClick={() => openProfile(otherId, title)} aria-label={`${title}, profile`}><strong className="truncate block">{title}</strong><small className="muted-2 truncate block">{subtitle}</small></button>
        : <div className="min-w-0 flex-1"><strong className="truncate block">{title}</strong><small className="muted-2 truncate block">{subtitle}</small></div>}
      {action}
      {!group && otherId && <button type="button" className="icon-btn" aria-label="Chat options" onClick={() => setMenu(true)}><AppIcon name="more" /></button>}
    </header>
    <div className="chat-body" ref={body} onScroll={(e) => {
      const el = e.currentTarget; atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; if (atBottom.current) seen();
    }}>
      {hasMore && <button type="button" className="text-btn chat-older" onClick={loadOlder}>Load earlier messages</button>}
      {!loaded && <div className="chat-loading" role="status" aria-label="Loading chat">{[0, 1, 2].map((i) =>
        <span key={i} className={`skeleton bubble-skel ${i === 1 ? "mine" : ""}`} aria-hidden />)}</div>}
      {loaded && !messages.length && !extra.length && !error && <p className="chat-system">Say hi. Messages are only seen by {group ? "people in this league" : title}.</p>}
      {all.map((row) => {
        if (row.hiddenCount) return <p key={row.key} className="chat-system">
          {row.hiddenCount === 1 ? "Message" : `${row.hiddenCount} messages`} from someone you blocked</p>;
        if (row.sys) {
          const m = row.sys;
          return <p key={m.id} className="chat-system">{m.who && <AvatarButton name={m.who.name} seed={m.who.id} size={22} />}{m.text}</p>;
        }
        const m = row.msg!;
        return <div key={m.id} className={`bubble-row ${m.mine ? "mine" : ""} ${m.pending ? "pending" : ""}`}>
          {!m.mine && group && <span className="bubble-name"><AvatarButton name={m.sender_name} seed={m.sender_id} size={20} />{m.sender_name}</span>}
          {m.deleted
            ? <p className="bubble deleted"><AppIcon name="trash" size={13} /> Message deleted</p>
            : <button type="button" className="bubble" disabled={m.pending} onClick={() => setPicked(m)}
              aria-label={`${m.mine ? "You" : m.sender_name}: ${m.body}. ${time(m.created_at)}. Options`}>{m.body}</button>}
          <small className="bubble-time" aria-hidden>{m.pending ? "Sending…" : time(m.created_at)}</small>
        </div>;
      })}
      {error && <p className="chat-error" role="alert">{error}</p>}
      {notice && <p className="chat-system" role="status">{notice}</p>}
    </div>
    {below && <button type="button" className="chat-new" onClick={() => { atBottom.current = true; body.current?.scrollTo({ top: body.current.scrollHeight, behavior: "smooth" }); }}><AppIcon name="down" size={15} />New messages</button>}
    {why ? <p className="chat-closed">{why}</p> : <>
      <div className="quick-replies" aria-label="Quick replies">
        {["Let's go 💪", "Proud of you!", "Gym later?", "🔥🔥🔥"].map((q) => <button type="button" key={q} disabled={!convId} onClick={() => send(q)}>{q}</button>)}
      </div>
      <form className="chat-compose" onSubmit={(e) => { e.preventDefault(); void send(draft); }}>
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Send a chat" aria-label="Message" maxLength={1000} />
        <button type="submit" className="send-btn" aria-label="Send" disabled={!draft.trim() || !convId || !canSend}><AppIcon name="send" size={18} /></button>
      </form>
    </>}

    <Sheet open={!!picked} onClose={() => setPicked(null)} title="Message">
      {picked && <div className="grid gap-2">
        <p className="small muted-2">{picked.mine ? "You" : picked.sender_name} · {time(picked.created_at)}</p>
        <p className="msg-quote">{picked.body}</p>
        {picked.body && <button type="button" className="setting-row" onClick={() => { void navigator.clipboard?.writeText(picked.body ?? ""); setPicked(null); }}>
          <span className="setting-icon"><AppIcon name="copy" size={18} /></span><span className="flex-1 text-left">Copy text</span></button>}
        {picked.mine
          ? <button type="button" className="setting-row" onClick={() => remove(picked)}>
            <span className="setting-icon danger-text"><AppIcon name="trash" size={18} /></span><span className="flex-1 text-left danger-text">Delete for everyone</span></button>
          : <button type="button" className="setting-row" onClick={() => { setReporting(picked); setPicked(null); }}>
            <span className="setting-icon"><AppIcon name="flag" size={18} /></span><span className="flex-1 text-left">Report message</span></button>}
      </div>}
    </Sheet>
    <Sheet open={!!reporting} onClose={() => setReporting(null)} title="Report message">
      {reporting && <div className="grid gap-2">
        <p className="small">What&apos;s wrong with it? {reporting.sender_name} won&apos;t be told who reported it.</p>
        {REASONS.map((r) => <button key={r} type="button" className="setting-row" onClick={() => report(reporting, r)}>
          <span className="flex-1 text-left">{r}</span><AppIcon name="chevron" size={16} /></button>)}
      </div>}
    </Sheet>
    <Sheet open={menu} onClose={() => setMenu(false)} title={title}>
      <button type="button" className="setting-row" onClick={toggleBlock}>
        <span className="setting-icon danger-text"><AppIcon name="block" size={18} /></span>
        <span className="min-w-0 flex-1 text-left"><strong className={`block ${blocked ? "" : "danger-text"}`}>{blocked ? `Unblock ${title}` : `Block ${title}`}</strong>
          <small className="muted-2">{blocked ? "They'll be able to message you again." : "They can't message you, and their messages are hidden for you everywhere."}</small></span>
      </button>
    </Sheet>
  </div></Overlay>;
}
