"use client";

import { useEffect, useRef, useState } from "react";
import { Avatar } from "@/features/avatar/Avatar";
import { AppIcon, Overlay, useDeviceState } from "../ui";

export type ChatMessage = { id: string; from: string; name?: string; text: string; at: number; kind?: "system";
  /** Whose picture goes with a system message. */
  who?: { id: string; name: string };
};

/**
 * Device-only chat. Messages are stored in this browser until a real
 * messaging backend exists; nothing is sent to anyone.
 */
export function useChat(meId: string, threadId: string) {
  return useDeviceState<ChatMessage[]>(`hl-chat-${meId}-${threadId}`, EMPTY);
}
const EMPTY: ChatMessage[] = [];

export function ChatThread({ meId, meName, threadId, title, subtitle, seed, onClose, extra = [], action }: {
  meId: string; meName: string; threadId: string; title: string; subtitle: string; seed: string;
  onClose: () => void; extra?: ChatMessage[]; action?: React.ReactNode;
}) {
  const [messages, setMessages] = useChat(meId, threadId);
  const [draft, setDraft] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const all = [...extra, ...messages].sort((a, b) => a.at - b.at);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [all.length]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function send(text: string) {
    const t = text.trim();
    if (!t) return;
    setMessages((m) => [...m, { id: crypto.randomUUID(), from: meId, name: meName, text: t.slice(0, 500), at: Date.now() }]);
    setDraft("");
  }

  return <Overlay><div className="chat-screen" role="dialog" aria-modal="true" aria-label={`Chat with ${title}`}>
    <header className="chat-head">
      <button type="button" className="icon-btn" onClick={onClose} aria-label="Back"><AppIcon name="back" /></button>
      {threadId.startsWith("league-") ? <span className="group-badge small"><AppIcon name="league" size={18} /></span> : <Avatar name={title} seed={seed} size={38} />}
      <div className="min-w-0 flex-1"><strong className="truncate block">{title}</strong><small className="muted-2 truncate block">{subtitle}</small></div>
      {action}
    </header>
    <div className="chat-body">
      <p className="chat-note"><AppIcon name="lock" size={13} /> Messages stay on this device for now. Sending to friends comes later.</p>
      {all.map((m) => m.kind === "system"
        ? <p key={m.id} className="chat-system">{m.who && <Avatar name={m.who.name} seed={m.who.id} size={22} />}{m.text}</p>
        : <div key={m.id} className={`bubble-row ${m.from === meId ? "mine" : ""}`}>
          {m.from !== meId && m.name && <span className="bubble-name"><Avatar name={m.name} seed={m.from} size={20} />{m.name}</span>}
          <p className="bubble">{m.text}</p>
        </div>)}
      <div ref={end} />
    </div>
    <div className="quick-replies" aria-label="Quick replies">
      {["Let's go 💪", "Proud of you!", "Gym later?", "🔥🔥🔥"].map((q) => <button type="button" key={q} onClick={() => send(q)}>{q}</button>)}
    </div>
    <form className="chat-compose" onSubmit={(e) => { e.preventDefault(); send(draft); }}>
      <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Send a chat" aria-label="Message" maxLength={500} />
      <button type="submit" className="send-btn" aria-label="Send" disabled={!draft.trim()}><AppIcon name="send" size={18} /></button>
    </form>
  </div></Overlay>;
}
