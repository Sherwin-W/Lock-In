"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { WinsSkeleton } from "@/components/LeagueSkeleton";
import { Avatar } from "@/features/avatar/Avatar";
import type { FeedItem } from "@/features/review/types";
import { AppIcon, Sheet, shortDate } from "../ui";
import { WinViewer } from "./WinViewer";
import type { EmojiFn, ReactFn } from "./reactions";
import type { Wins } from "./useWins";

type Person = { user_id: string; display_name: string; is_me: boolean };

/** The league's last 7 days as a photo grid, for everyone or one person. */
export function WinsGallery({ people, wins, onReact, onEmoji, pendingReact }: {
  people: Person[]; wins: Wins; onReact: ReactFn; onEmoji: EmojiFn; pendingReact: string | null;
}) {
  const [who, setWho] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [about, setAbout] = useState(false);
  const { load, loadMore } = wins;
  const list = wins.list(who);
  const items = list?.items ?? [];
  const person = people.find((p) => p.user_id === who);
  useEffect(() => { void load(who); }, [who, load]);

  // Load on while the end of the grid comes near.
  const end = useRef<HTMLDivElement>(null);
  const more = useCallback(() => { void loadMore(who); }, [loadMore, who]);
  const waiting = list?.state === "ready" && list.more;
  useEffect(() => {
    if (!waiting || !end.current) return;
    const watch = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) more(); }, { rootMargin: "500px 0px" });
    watch.observe(end.current);
    return () => watch.disconnect();
  }, [waiting, more, items.length]);

  const close = useCallback(() => {
    setOpenId((id) => { if (id) requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-win="${id}"]`)?.focus({ preventScroll: true })); return null; });
  }, []);
  const chip = (id: string | null, label: string, face: React.ReactNode) => <button key={id ?? "all"} type="button" className="story" aria-pressed={who === id} onClick={() => setWho(id)}>
    <span className="story-ring">{face}</span><small className="truncate">{label}</small></button>;

  return <section id="wins" className="wins-panel" aria-labelledby="wins-title">
    <div className="panel-row"><h2 id="wins-title" className="panel-title">Wins <span className="muted-2 small">last 7 days</span></h2>
      <button type="button" className="icon-btn small" onClick={() => setAbout(true)} aria-label="About wins and thumbs"><AppIcon name="info" size={18} /></button></div>
    <div className="story-row" role="group" aria-label="Show wins from">
      {chip(null, "Everyone", <span className="story-all"><AppIcon name="users" size={22} /></span>)}
      {people.map((p) => chip(p.user_id, p.is_me ? "You" : p.display_name, <Avatar name={p.display_name} seed={p.user_id} size={50} />))}
    </div>

    {!list || (list.state === "loading" && !items.length) ? <div role="status" aria-label="Loading wins"><WinsSkeleton /></div>
      : items.length ? <ul className="wins-grid">{items.map((item) => <Tile key={item.checkin_id} item={item} wins={wins} face={who === null} onOpen={setOpenId} />)}</ul>
        : list.state === "failed" ? <div className="empty" role="alert"><AppIcon name="wins" size={28} /><p>Couldn&apos;t load the wins. Check your connection.</p>
          <button type="button" className="pill-btn" onClick={() => void load(who)}>Try again</button></div>
          : <div className="empty"><AppIcon name="camera" size={28} />
            <p>{person ? person.is_me ? "Nothing from you in the last 7 days. Check in from Tasks and it shows up here." : `Nothing from ${person.display_name} in the last 7 days.`
              : "No wins yet. Check in from Tasks and your photo or video shows up here."}</p></div>}
    <div ref={end} aria-hidden />
    {list?.state === "more" && <div className="wins-more" role="status"><span className="spinner" /><span className="sr-only">Loading more wins</span></div>}
    {list?.state === "failed" && items.length > 0 && <div className="wins-more"><button type="button" className="pill-btn" onClick={() => void loadMore(who)}>Couldn&apos;t load more. Try again</button></div>}

    {openId && <WinViewer items={items} at={openId} wins={wins} onAt={setOpenId} onClose={close} onReact={onReact} onEmoji={onEmoji}
      pendingReact={pendingReact} more={!!list?.more} onMore={more} />}

    <Sheet open={about} onClose={() => setAbout(false)} title="Wins and thumbs">
      <p className="small">Every check-in photo and video from your league lands here for 7 days. Tap someone&apos;s circle to see just their wins.</p>
      <p className="small mt-3">Open one and give it a thumbs up if it fits the task, or a thumbs down if it doesn&apos;t. Tap again to take it back. Everyone sees the totals, not who voted.</p>
      <p className="small mt-3">Add an emoji to cheer it on. Emojis show who sent them.</p>
      <p className="small muted-2 mt-3">Thumbs don&apos;t change points yet. They show the league what everyone thinks.</p>
    </Sheet>
  </section>;
}

function Tile({ item, wins, face, onOpen }: { item: FeedItem; wins: Wins; face: boolean; onOpen: (id: string) => void }) {
  const proof = item.proofs[0];
  // Photos from before thumbnails have only themselves; a video without one gets its symbol.
  const path = proof && (proof.thumb ?? (proof.kind === "video" ? null : proof.path));
  const url = wins.url(path);
  const [state, setState] = useState<{ url: string; ok: boolean } | null>(null);
  const tried = useRef(false);
  const ok = url && state?.url === url ? state.ok : null;
  const failed = async () => {
    if (!tried.current && path) { tried.current = true; if (await wins.need([path], true)) return; }
    if (url) setState({ url, ok: false });
  };
  const r = item.reactions ?? { up: 0, down: 0, mine: null };
  const seconds = proof?.duration_ms ? Math.max(1, Math.round(proof.duration_ms / 1000)) : null;
  return <li><button type="button" className="win-tile" data-win={item.checkin_id} onClick={() => onOpen(item.checkin_id)}
    aria-label={`${item.is_me ? "Your" : `${item.display_name}'s`} ${item.habit_label}, ${shortDate(item.checkin_date)}${proof?.kind === "video" ? ", video" : ""}, ${r.up} up, ${r.down} down`}>
    {url && ok !== false
      // eslint-disable-next-line @next/next/no-img-element -- authorized short-lived URL
      ? <img src={url} alt="" width={400} height={400} loading="lazy" decoding="async" draggable={false} style={{ opacity: ok ? 1 : 0 }}
        ref={(el) => { if (el?.complete && el.naturalWidth && ok === null) setState({ url, ok: true }); }} onLoad={() => setState({ url, ok: true })} onError={() => void failed()} />
      : <span className="win-plain"><AppIcon name={proof ? (proof.kind === "video" ? "video" : "camera") : "check"} size={20} /><span>{item.habit_label}</span></span>}
    {proof?.kind === "video" && <span className="win-video" aria-hidden><AppIcon name="play" size={11} filled />{seconds ? `0:${String(seconds).padStart(2, "0")}` : ""}</span>}
    {face && <span className="win-face" aria-hidden><Avatar name={item.display_name} seed={item.user_id} size={22} /></span>}
  </button></li>;
}
