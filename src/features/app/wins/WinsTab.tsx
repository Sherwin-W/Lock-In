"use client";

import { useEffect, useState } from "react";
import type { FeedItem } from "@/features/review/types";
import { AppIcon, Avatar, colorFor, Overlay, Sheet, shortDate } from "../ui";

/** Photo wall of the league's last 7 days of check-ins. Peer review is hidden for now. */
export function WinsTab({ items, urls, today }: { items: FeedItem[]; urls: Record<string, string>; today: string }) {
  const [who, setWho] = useState<string | null>(null);
  const [index, setIndex] = useState<number | null>(null);
  const [about, setAbout] = useState(false);
  const people = [...new Map(items.map((i) => [i.user_id, i])).values()];
  const shown = items.filter((i) => !who || i.user_id === who);
  const current = index === null ? null : shown[index];

  useEffect(() => {
    if (index === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIndex(null);
      if (e.key === "ArrowRight") setIndex((i) => (i === null ? i : Math.min(shown.length - 1, i + 1)));
      if (e.key === "ArrowLeft") setIndex((i) => (i === null ? i : Math.max(0, i - 1)));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, shown.length]);

  return <div className="tab-page">
    <header className="tab-head">
      <div className="min-w-0"><p className="tab-kicker">Last 7 days</p><h1 className="tab-title">Wins</h1></div>
      <button type="button" className="icon-btn" onClick={() => setAbout(true)} aria-label="About wins"><AppIcon name="info" /></button>
    </header>

    <div className="story-row" role="group" aria-label="Filter by friend">
      <button type="button" className={`story ${who === null ? "on" : ""}`} onClick={() => setWho(null)}>
        <span className="story-ring all"><AppIcon name="wins" size={22} /></span><small>Everyone</small></button>
      {people.map((p) => <button type="button" key={p.user_id} className={`story ${who === p.user_id ? "on" : ""}`} onClick={() => setWho(p.user_id)}>
        <span className={`story-ring ${p.checkin_date === today ? "fresh" : ""}`}><Avatar name={p.display_name} seed={p.user_id} size={52} /></span>
        <small>{p.is_me ? "You" : p.display_name}</small></button>)}
    </div>

    {shown.length ? <ul className="wins-grid">{shown.map((item, i) => {
      const url = item.proofs[0] && urls[item.proofs[0].path];
      return <li key={item.checkin_id}><button type="button" className="win-tile" onClick={() => setIndex(i)}
        aria-label={`${item.is_me ? "Your" : `${item.display_name}'s`} ${item.habit_label}, ${shortDate(item.checkin_date)}`}
        style={url ? undefined : { background: colorFor(item.user_id) }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- authorized short-lived URL */}
        {url ? <img src={url} alt="" loading="lazy" /> : <span className="win-text">{item.habit_label}</span>}
        <span className="win-cap">{item.is_me ? "You" : item.display_name}</span>
      </button></li>;
    })}</ul> : <div className="empty"><AppIcon name="camera" size={28} /><p>No wins yet. Check in from Tasks and your photo shows up here.</p></div>}

    {current && <Overlay><div className="viewer" role="dialog" aria-modal="true" aria-label={`${current.display_name}'s win`} onClick={() => setIndex(null)}>
      <div className="viewer-top" onClick={(e) => e.stopPropagation()}>
        <Avatar name={current.display_name} seed={current.user_id} size={36} />
        <div className="min-w-0 flex-1"><strong>{current.is_me ? "You" : current.display_name}</strong><small>{current.habit_label} · {shortDate(current.checkin_date)}</small></div>
        <button type="button" className="icon-btn light" onClick={() => setIndex(null)} aria-label="Close"><AppIcon name="close" /></button>
      </div>
      <div className="viewer-photo" onClick={(e) => e.stopPropagation()}>
        {current.proofs.map((p) => urls[p.path]
          // eslint-disable-next-line @next/next/no-img-element -- authorized short-lived URL
          ? <img key={p.path} src={urls[p.path]} alt={`${current.display_name}'s photo for ${current.habit_label}`} />
          : null)}
        {!current.proofs.some((p) => urls[p.path]) && <p className="viewer-empty">This win was logged before photos were required.</p>}
      </div>
      <div className="viewer-nav" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="icon-btn light" disabled={index === 0} onClick={() => setIndex((i) => (i ?? 1) - 1)} aria-label="Previous"><AppIcon name="back" /></button>
        <span>{(index ?? 0) + 1} / {shown.length}</span>
        <button type="button" className="icon-btn light" disabled={index === shown.length - 1} onClick={() => setIndex((i) => (i ?? 0) + 1)} aria-label="Next"><AppIcon name="chevron" /></button>
      </div>
    </div></Overlay>}

    <Sheet open={about} onClose={() => setAbout(false)} title="About wins">
      <p className="small">Every check-in photo from your league lands here for 7 days. Tap someone&apos;s circle to see just their wins.</p>
      <p className="small muted-2 mt-3">Photo reviews (challenge, vote, appeal) are switched off while we keep things simple. Any photo counts for now.</p>
    </Sheet>
  </div>;
}
