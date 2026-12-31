"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AvatarButton } from "@/features/avatar/AvatarViewer";
import { ZoomSurface } from "@/features/media/ZoomSurface";
import { LP_PER_CHECKIN } from "@/features/progression/ranks";
import type { FeedItem, FeedProof } from "@/features/review/types";
import { OpenProfileContext, useOpenProfile } from "../members/open-profile";
import { AppIcon, Overlay } from "../ui";
import type { Wins } from "./useWins";
import { Emojis, Thumbs, type EmojiFn, type ReactFn } from "./reactions";

const STATUS: Record<FeedItem["status"], string> = {
  clear: "Counted", challenged: "Under review", upheld: "Reviewed and counted", rejected: "Didn't count", appealing: "Being appealed",
};
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** One win, full screen, with the rest of the gallery a swipe away. */
export function WinViewer({ items, at, wins, onAt, onClose, onReact, onEmoji, pendingReact, more, onMore }: {
  items: FeedItem[]; at: string; wins: Wins; onAt: (id: string) => void; onClose: () => void;
  onReact: ReactFn; onEmoji: EmojiFn; pendingReact: string | null; more: boolean; onMore: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const openProfile = useOpenProfile();
  /** Profiles open where the gallery is, so this makes way first. */
  const toProfile = useMemo(() => openProfile && ((id: string, name: string) => { onClose(); openProfile(id, name); }), [openProfile, onClose]);
  const [from, setFrom] = useState(0);
  const index = items.findIndex((i) => i.checkin_id === at);
  const item = items[index];
  const { need } = wins;
  const can = useCallback((step: 1 | -1) => !!items[index + step], [items, index]);
  const go = useCallback((step: 1 | -1) => { const next = items[index + step]; if (next) { setFrom(step); onAt(next.checkin_id); } }, [items, index, onAt]);

  useEffect(() => { root.current?.focus({ preventScroll: true }); }, []);
  // It was undone while someone was looking at it.
  useEffect(() => { if (!item) onClose(); }, [item, onClose]);
  useEffect(() => { if (more && index >= items.length - 4) onMore(); }, [more, index, items.length, onMore]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as Element).closest?.("input")) return;
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, onClose]);
  // The newest evidence is the one under review; an appeal adds a second photo.
  const [which, setWhich] = useState(0);
  useEffect(() => setWhich(0), [at]);
  const proof: FeedProof | undefined = item?.proofs[Math.min(which, Math.max(0, item.proofs.length - 1))];
  // This one now, and the next photo quietly. Never a video nobody opened.
  const nextPhoto = items[index + 1]?.proofs[0];
  const path = proof?.path, ahead = nextPhoto?.kind === "photo" ? nextPhoto.path : undefined;
  useEffect(() => { void need([path, ahead].filter((p): p is string => !!p)); }, [path, ahead, need]);
  const aheadUrl = wins.url(ahead), currentReady = !path || !!wins.url(path);
  useEffect(() => { if (aheadUrl && currentReady) { const t = setTimeout(() => { new Image().src = aheadUrl; }, 400); return () => clearTimeout(t); } }, [aheadUrl, currentReady]);

  if (!item) return null;
  const when = new Date(item.created_at);
  return <Overlay><div ref={root} tabIndex={-1} className="viewer win-viewer" role="dialog" aria-modal="true" aria-label={`${item.display_name}'s win`}>
    <div className="viewer-top">
      <OpenProfileContext.Provider value={toProfile}><AvatarButton name={item.display_name} seed={item.user_id} size={38} /></OpenProfileContext.Provider>
      <button type="button" className="viewer-who" onClick={() => toProfile?.(item.user_id, item.display_name)}><strong className="truncate block">{item.is_me ? "You" : item.display_name}</strong><small className="truncate">{item.habit_label}</small></button>
      <button type="button" className="icon-btn light" onClick={onClose} aria-label="Close"><AppIcon name="close" /></button>
    </div>
    <ZoomSurface key={`${at}-${which}`} zoomable={proof?.kind === "photo"} shade={root} onDismiss={onClose} canStep={can} onStep={go}
      onTap={(onMedia) => { if (!onMedia) onClose(); }}>
      {proof ? <Media key={proof.path} proof={proof} wins={wins} from={from} alt={`${item.display_name}'s ${proof.kind} for ${item.habit_label}`} />
        : <p className="viewer-empty">This win was logged before photos were required.</p>}
    </ZoomSurface>
    <div className="viewer-bottom">
      {item.proofs.length > 1 && <div className="viewer-rounds">{item.proofs.map((p, i) => <button key={p.path} type="button" className="pill-btn" aria-pressed={i === which} onClick={() => setWhich(i)}>{i ? "Appeal photo" : "First photo"}</button>)}</div>}
      {item.caption && <p className="viewer-caption">“{item.caption}”</p>}
      {proof?.note && <p className="viewer-ask">“{proof.note}”</p>}
      <p className="viewer-facts"><span>{when.toLocaleDateString([], { month: "short", day: "numeric" })}, {when.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span>
        <span>{item.counts ? `+${LP_PER_CHECKIN} LP` : "0 LP"}</span><span>{proof ? `${proof.kind === "video" ? "Video" : "Photo"} proof · ${STATUS[item.status]}` : STATUS[item.status]}</span></p>
      {!item.is_me && proof && <p className="viewer-ask">Does this count for “{item.habit_label}”?</p>}
      <div className="viewer-react"><Thumbs item={item} onReact={onReact} pending={pendingReact === item.checkin_id} dark />
        <Emojis item={item} onEmoji={onEmoji} dark /></div>
      <div className="viewer-nav">
        <button type="button" className="icon-btn light" disabled={!can(-1)} onClick={() => go(-1)} aria-label="Previous"><AppIcon name="back" /></button>
        <span>{index + 1} / {items.length}{more ? "+" : ""}</span>
        <button type="button" className="icon-btn light" disabled={!can(1)} onClick={() => go(1)} aria-label="Next"><AppIcon name="chevron" /></button>
      </div>
    </div>
  </div></Overlay>;
}

/** The photo or video, in its own shape from the start, over its blurred thumbnail until it's here. */
function Media({ proof, wins, from, alt }: { proof: FeedProof; wins: Wins; from: number; alt: string }) {
  const url = wins.url(proof.path), thumb = wins.url(proof.thumb);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const tried = useRef(false);
  const { need } = wins;
  /** The address may simply have run out: get a new one, once. */
  const failed = useCallback(async () => {
    if (!tried.current) { tried.current = true; if (await need([proof.path], true)) return; }
    setState("failed");
  }, [need, proof.path]);
  // No address at all: it isn't there any more, or the connection is gone.
  useEffect(() => { if (url || state === "failed") return; const t = setTimeout(() => void failed(), 6000); return () => clearTimeout(t); }, [url, state, failed]);
  const ready = useCallback(() => setState("ready"), []);
  const shape = { "--ratio": proof.width && proof.height ? proof.width / proof.height : 0.75, "--from": from } as React.CSSProperties;
  if (state === "failed") return <div className="media-frame none" style={shape} role="alert"><AppIcon name={proof.kind === "video" ? "video" : "camera"} size={28} />
    <p>This {proof.kind} isn&apos;t available right now.</p><button type="button" className="pill-btn" onClick={() => { tried.current = false; setState("loading"); void need([proof.path], true); }}>Try again</button></div>;
  return <div className="media-frame" style={shape}>
    {/* eslint-disable-next-line @next/next/no-img-element -- authorized short-lived URL */}
    {thumb && state === "loading" && <img src={thumb} alt="" className="media-blur" draggable={false} />}
    {state === "loading" && <span className="spinner media-wait" role="status" aria-label="Loading" />}
    {url && (proof.kind === "video"
      ? <Player src={url} label={alt} onReady={ready} onFailed={failed} />
      // eslint-disable-next-line @next/next/no-img-element -- authorized short-lived URL
      : <img key={url} src={url} alt={alt} draggable={false} className={`media-full ${state}`} ref={(el) => { if (el?.complete && el.naturalWidth) ready(); }} onLoad={ready} onError={() => void failed()} />)}
  </div>;
}

/** Plays inside the page, silent until asked. Only ever one exists, and it lets go of the file when it leaves. */
function Player({ src, label, onReady, onFailed }: { src: string; label: string; onReady: () => void; onFailed: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(0);
  useEffect(() => {
    const v = video.current!;
    v.muted = true; // React doesn't write the attribute phones check
    v.src = src;
    void v.play().catch(() => {}); // low-power mode refuses: the play button is there
    const hide = () => { if (document.visibilityState !== "visible") v.pause(); };
    document.addEventListener("visibilitychange", hide);
    return () => { document.removeEventListener("visibilitychange", hide); v.pause(); v.removeAttribute("src"); v.load(); };
  }, [src]);
  const toggle = () => { const v = video.current!; if (v.paused) void v.play().catch(() => {}); else v.pause(); };
  return <>
    <video ref={video} className="media-full ready" playsInline muted={muted} loop preload="metadata" aria-label={label}
      onLoadedData={onReady} onLoadedMetadata={(e) => setLength(e.currentTarget.duration)} onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={(e) => { if (e.currentTarget.getAttribute("src")) onFailed(); }} />
    <div className="viewer-controls">
      <button type="button" onClick={toggle} aria-label={playing ? "Pause" : "Play"}><AppIcon name={playing ? "pause" : "play"} size={20} filled /></button>
      <input type="range" min={0} max={length || 1} step={0.05} value={time} aria-label="Position in video" aria-valuetext={`${clock(time)} of ${clock(length)}`}
        onChange={(e) => { const t = Number(e.target.value); setTime(t); if (video.current) video.current.currentTime = t; }} />
      <span>{clock(time)}</span>
      <button type="button" onClick={() => setMuted((m) => !m)} aria-label={muted ? "Turn sound on" : "Turn sound off"}><AppIcon name={muted ? "mute" : "sound"} size={20} /></button>
    </div>
  </>;
}
