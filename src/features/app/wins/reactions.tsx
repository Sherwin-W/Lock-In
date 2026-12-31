"use client";

import { useState } from "react";
import { EMOJIS, type FeedItem, type Reactions } from "@/features/review/types";
import { AppIcon } from "../ui";

export type ReactFn = (checkinId: string, vote: 1 | -1 | 0) => Promise<void>;
export type EmojiFn = (checkinId: string, emoji: string) => Promise<void>;

/** Emoji reactions, with names. Others' photos get a picker; your own shows who reacted. */
export function Emojis({ item, onEmoji, dark = false }: { item: FeedItem; onEmoji: EmojiFn; dark?: boolean }) {
  const [picking, setPicking] = useState(false);
  const list = item.emojis ?? [];
  const who = list.map((e) => `${e.emoji} ${e.names.join(", ")}`).join(" · ");
  return <div className={`emojis ${dark ? "dark" : ""}`}>
    <div className="emoji-row" role="group" aria-label="Reactions">
      {list.map((e) => item.is_me
        ? <span key={e.emoji} className="emoji-chip" aria-label={`${e.emoji} from ${e.names.join(", ")}`}>{e.emoji}<b>{e.count}</b></span>
        : <button key={e.emoji} type="button" className="emoji-chip" aria-pressed={e.mine} onClick={() => onEmoji(item.checkin_id, e.emoji)}
          aria-label={`${e.emoji} ${e.count}${e.mine ? ", yours. Tap to take it back" : ""}`}>{e.emoji}<b>{e.count}</b></button>)}
      {!item.is_me && <button type="button" className="emoji-chip add" aria-expanded={picking} onClick={() => setPicking((v) => !v)}
        aria-label="Add a reaction">{picking ? <AppIcon name="close" size={14} /> : <><AppIcon name="plus" size={14} /><span aria-hidden>🙂</span></>}</button>}
    </div>
    {picking && <div className="emoji-picker" role="group" aria-label="Pick a reaction">{EMOJIS.map((e) => {
      const mine = list.some((x) => x.emoji === e && x.mine);
      return <button key={e} type="button" aria-pressed={mine} onClick={() => { void onEmoji(item.checkin_id, e); setPicking(false); }}>{e}</button>;
    })}</div>}
    {list.length > 0 && <p className="emoji-names">{who}</p>}
  </div>;
}

/** Thumbs up / down for a photo. Your own photo shows the counts only. */
export function Thumbs({ item, onReact, pending, dark = false }: { item: FeedItem; onReact: ReactFn; pending: boolean; dark?: boolean }) {
  const r: Reactions = item.reactions ?? { up: 0, down: 0, mine: null };
  if (item.is_me) {
    return <p className={`thumb-summary ${dark ? "dark" : ""}`} aria-label={`${r.up} thumbs up, ${r.down} thumbs down from your league`}>
      <AppIcon name="thumbUp" size={16} />{r.up}<AppIcon name="thumbDown" size={16} />{r.down}<span>from your league</span></p>;
  }
  const vote = (v: 1 | -1) => onReact(item.checkin_id, r.mine === v ? 0 : v);
  return <div className={`thumbs ${dark ? "dark" : ""}`} role="group" aria-label="Does this photo count?">
    <button type="button" aria-pressed={r.mine === 1} disabled={pending} onClick={() => vote(1)}
      aria-label={`Thumbs up: counts (${r.up})`}><AppIcon name="thumbUp" size={18} filled={r.mine === 1} /><span>{r.up}</span></button>
    <button type="button" aria-pressed={r.mine === -1} disabled={pending} onClick={() => vote(-1)}
      aria-label={`Thumbs down: doesn't count (${r.down})`}><AppIcon name="thumbDown" size={18} filled={r.mine === -1} /><span>{r.down}</span></button>
  </div>;
}
