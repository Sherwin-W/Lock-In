"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AppIcon, Overlay } from "@/features/app/ui";
import { useOpenProfile } from "@/features/app/members/open-profile";
import { ZoomSurface } from "@/features/media/ZoomSurface";
import { Avatar } from "./Avatar";
import { useAvatar } from "./store";

type Person = { id: string; name: string };
type Opened = Person & { from: HTMLElement | null; onProfile?: () => void };
const ViewerContext = createContext<((p: Opened) => void) | null>(null);

/** Puts one picture viewer above everything inside it. */
export function AvatarViewerProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState<Opened | null>(null);
  return <ViewerContext.Provider value={setOpen}>{children}
    {open && <AvatarViewer key={open.id} person={open} onClose={() => { setOpen(null); open.from?.focus?.({ preventScroll: true }); }} />}
  </ViewerContext.Provider>;
}

/**
 * Someone's picture that opens full screen when tapped. Without a picture there
 * is nothing to look at closer, so a tap goes to their profile instead; when
 * there is no profile to open either, it is just the picture.
 */
export function AvatarButton({ name, seed, className = "", profile = true, ...rest }: {
  name: string; seed: string; size?: number; ring?: string; badge?: React.ReactNode; className?: string;
  /** False where the profile is what's already open. */
  profile?: boolean;
}) {
  const view = useContext(ViewerContext);
  const openProfile = useOpenProfile();
  const onProfile = profile && openProfile ? () => openProfile(seed, name) : undefined;
  const picture = useAvatar(seed);
  const button = useRef<HTMLButtonElement>(null);
  const face = <Avatar name={name} seed={seed} {...rest} />;
  const canView = !!picture?.url && !!view;
  if (!canView && !onProfile) return <span className={`avatar-tap ${className}`}>{face}</span>;
  return <button ref={button} type="button" className={`avatar-tap ${className}`} aria-haspopup="dialog"
    aria-label={canView ? `${name}'s picture` : `${name}'s profile`}
    onClick={(e) => { e.stopPropagation(); if (canView) view({ id: seed, name, from: button.current, onProfile }); else onProfile!(); }}>{face}</button>;
}

const GROW_MS = 220;

function AvatarViewer({ person, onClose }: { person: Opened; onClose: () => void }) {
  const picture = useAvatar(person.id);
  const root = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const closing = useRef(false);
  const [failed, setFailed] = useState(false);

  /** Grow out of the small picture, or shrink back into it. */
  const grow = useCallback((out: boolean) => {
    const face = person.from?.querySelector(".avatar-face") ?? person.from, img = image.current;
    if (!face || !img || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
    const a = face.getBoundingClientRect(), b = img.getBoundingClientRect();
    const seen = a.width > 0 && a.bottom > 0 && a.top < window.innerHeight;
    if (!seen || !b.width) return null;
    const small = { transform: `translate(${a.left + a.width / 2 - b.left - b.width / 2}px, ${a.top + a.height / 2 - b.top - b.height / 2}px) scale(${a.width / b.width})`, borderRadius: "50%" };
    const full = { transform: "none", borderRadius: "24px" };
    return img.animate(out ? [full, small] : [small, full], { duration: GROW_MS, easing: "cubic-bezier(.22,.8,.3,1)", fill: out ? "forwards" : "none" });
  }, [person.from]);

  const close = useCallback((then?: () => void) => {
    if (closing.current) return;
    closing.current = true;
    root.current?.classList.add("leaving");
    const done = () => { onClose(); then?.(); };
    const move = grow(true);
    if (move) setTimeout(done, GROW_MS - 20); else done();
  }, [grow, onClose]);

  useEffect(() => {
    root.current?.focus({ preventScroll: true });
    grow(false);
    // Before anything underneath hears it, so only the picture closes.
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopImmediatePropagation(); close(); } };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [grow, close]);

  return <Overlay><div ref={root} tabIndex={-1} className="viewer avatar-viewer" role="dialog" aria-modal="true" aria-label={`${person.name}'s profile picture`}>
    <ZoomSurface shade={root} onDismiss={() => close()} onTap={(onMedia) => { if (!onMedia) close(); }}>
      {picture?.url && !failed
        // eslint-disable-next-line @next/next/no-img-element -- authorized short-lived URL
        ? <img ref={image} src={picture.url} alt={`${person.name}'s profile picture`} draggable={false} className="avatar-large" onError={() => setFailed(true)} />
        : <p className="viewer-empty">This picture isn&apos;t available right now.</p>}
    </ZoomSurface>
    <div className="viewer-top floating">
      <strong className="min-w-0 flex-1 truncate">{person.name}</strong>
      <button type="button" className="icon-btn light" onClick={() => close()} aria-label="Close picture"><AppIcon name="close" /></button>
    </div>
    {person.onProfile && <div className="avatar-viewer-foot">
      <button type="button" className="pill-btn" onClick={() => close(person.onProfile)}><AppIcon name="profile" size={16} />View profile</button></div>}
  </div></Overlay>;
}
