"use client";

import { useEffect, useState } from "react";
import { Avatar, colorFor } from "@/features/avatar/Avatar";
import { EMOJIS, type FeedItem, type Reactions } from "@/features/review/types";
import { AppIcon, Overlay, Sheet, shortDate } from "../ui";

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

/** Photo wall of the league's last 7 days, inside the League tab. */
export function WinsWall({ items, urls, today, onReact, onEmoji, pendingReact }: {
  items: FeedItem[]; urls: Record<string, string>; today: string; onReact: ReactFn; onEmoji: EmojiFn; pendingReact: string | null;
}) {
  const [who, setWho] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [about, setAbout] = useState(false);
  const people = [...new Map(items.map((i) => [i.user_id, i])).values()];
  const shown = items.filter((i) => !who || i.user_id === who);
  const index = openId === null ? -1 : shown.findIndex((i) => i.checkin_id === openId);
  const current = index >= 0 ? shown[index] : null;
  const go = (i: number) => setOpenId(shown[Math.max(0, Math.min(shown.length - 1, i))]?.checkin_id ?? null);

  useEffect(() => {
    if (!current) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenId(null);
      if (e.key === "ArrowRight") go(index + 1);
      if (e.key === "ArrowLeft") go(index - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return <section className="panel wins-panel" aria-labelledby="wins-title">
    <div className="panel-row"><h2 id="wins-title" className="panel-title">Wins · last 7 days</h2>
      <button type="button" className="icon-btn small" onClick={() => setAbout(true)} aria-label="About wins and thumbs"><AppIcon name="info" size={18} /></button></div>
    <div className="story-row" role="group" aria-label="Filter by friend">
      <button type="button" className={`story ${who === null ? "on" : ""}`} onClick={() => setWho(null)}>
        <span className="story-ring all"><AppIcon name="wins" size={22} /></span><small>Everyone</small></button>
      {people.map((p) => <button type="button" key={p.user_id} className={`story ${who === p.user_id ? "on" : ""}`} onClick={() => setWho(p.user_id)}>
        <span className={`story-ring ${p.checkin_date === today ? "fresh" : ""}`}><Avatar name={p.display_name} seed={p.user_id} size={52} /></span>
        <small>{p.is_me ? "You" : p.display_name}</small></button>)}
    </div>

    {shown.length ? <ul className="wins-grid">{shown.map((item) => {
      const url = item.proofs[0] && urls[item.proofs[0].path];
      const r = item.reactions ?? { up: 0, down: 0, mine: null };
      return <li key={item.checkin_id}><button type="button" className="win-tile" onClick={() => setOpenId(item.checkin_id)}
        aria-label={`${item.is_me ? "Your" : `${item.display_name}'s`} ${item.habit_label}, ${shortDate(item.checkin_date)}, ${r.up} up, ${r.down} down`}
        style={url ? undefined : { background: colorFor(item.user_id) }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- authorized short-lived URL */}
        {url ? <img src={url} alt="" loading="lazy" /> : <span className="win-text">{item.habit_label}</span>}
        <span className="win-cap"><Avatar name={item.display_name} seed={item.user_id} size={18} /><span className="truncate">{item.is_me ? "You" : item.display_name}</span></span>
        {(r.up > 0 || r.down > 0) && <span className="win-thumbs" aria-hidden>👍{r.up} 👎{r.down}</span>}
        {item.emojis?.length ? <span className="win-emojis" aria-hidden>{item.emojis.slice(0, 3).map((e) => e.emoji).join("")}</span> : null}
      </button></li>;
    })}</ul> : <div className="empty"><AppIcon name="camera" size={28} /><p>No wins yet. Check in from Tasks and your photo shows up here.</p></div>}

    {current && <Overlay><div className="viewer" role="dialog" aria-modal="true" aria-label={`${current.display_name}'s win`} onClick={() => setOpenId(null)}>
      <div className="viewer-top" onClick={(e) => e.stopPropagation()}>
        <Avatar name={current.display_name} seed={current.user_id} size={36} />
        <div className="min-w-0 flex-1"><strong>{current.is_me ? "You" : current.display_name}</strong><small>{current.habit_label} · {shortDate(current.checkin_date)}</small></div>
        <button type="button" className="icon-btn light" onClick={() => setOpenId(null)} aria-label="Close"><AppIcon name="close" /></button>
      </div>
      <div className="viewer-photo" onClick={(e) => e.stopPropagation()}>
        {current.proofs.map((p) => urls[p.path]
          // eslint-disable-next-line @next/next/no-img-element -- authorized short-lived URL
          ? <img key={p.path} src={urls[p.path]} alt={`${current.display_name}'s photo for ${current.habit_label}`} />
          : null)}
        {!current.proofs.some((p) => urls[p.path]) && <p className="viewer-empty">This win was logged before photos were required.</p>}
      </div>
      <div className="viewer-bottom" onClick={(e) => e.stopPropagation()}>
        {current.caption && <p className="viewer-caption">“{current.caption}”</p>}
        <p className="viewer-ask">{current.is_me ? "Your photo" : `Does this count for “${current.habit_label}”?`}</p>
        <Thumbs item={current} onReact={onReact} pending={pendingReact === current.checkin_id} dark />
        <Emojis item={current} onEmoji={onEmoji} dark />
        <div className="viewer-nav">
          <button type="button" className="icon-btn light" disabled={index === 0} onClick={() => go(index - 1)} aria-label="Previous"><AppIcon name="back" /></button>
          <span>{index + 1} / {shown.length}</span>
          <button type="button" className="icon-btn light" disabled={index === shown.length - 1} onClick={() => go(index + 1)} aria-label="Next"><AppIcon name="chevron" /></button>
        </div>
      </div>
    </div></Overlay>}

    <Sheet open={about} onClose={() => setAbout(false)} title="Wins and thumbs">
      <p className="small">Every check-in photo from your league lands here for 7 days. Tap someone&apos;s circle to see just their wins.</p>
      <p className="small mt-3">Open a photo and give it a thumbs up if it fits the task, or a thumbs down if it doesn&apos;t. Tap again to take it back. Everyone sees the totals, not who voted.</p>
      <p className="small mt-3">Add an emoji to cheer a photo on. Emojis show who sent them.</p>
      <p className="small muted-2 mt-3">Thumbs don&apos;t change points yet. They show the league what everyone thinks.</p>
    </Sheet>
  </section>;
}
