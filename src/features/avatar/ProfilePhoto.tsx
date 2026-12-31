"use client";

import { BusyButton } from "@/components/BusyButton";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppIcon, Overlay, Sheet, type IconName } from "@/features/app/ui";
import { manualPlatform } from "@/features/pwa/platform";
import { friendlyError } from "@/lib/result";
import { deleteAvatar, uploadAvatar } from "./api";
import { Avatar } from "./Avatar";
import { CameraCapture } from "./CameraCapture";
import type { View } from "./crop";
import { openPhoto, PhotoError, renderAvatar } from "./photo";
import { PhotoEditor } from "./PhotoEditor";
import { AvatarContext, useAvatar, useAvatarStore, type AvatarMap, type AvatarRef } from "./store";

type Step = "menu" | "camera" | "edit" | "view" | "remove";

/** Your own picture, with everything needed to change it. */
export function ProfilePhoto({ me, size = 84, onChange }: {
  me: { id: string; name: string }; size?: number; onChange: (picture: AvatarRef | null) => void;
}) {
  const current = useAvatar(me.id);
  const [step, setStep] = useState<Step | null>(null);
  const [source, setSource] = useState<HTMLCanvasElement | null>(null);
  const [opening, setOpening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const library = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const working = useRef(false); // state is too slow to stop a double tap
  const attempt = useRef(0);

  const goTo = useCallback((next: Step | null) => { setError(null); setStep(next); }, []);
  const close = useCallback(() => {
    if (working.current) return;
    attempt.current += 1; // a photo still opening is no longer wanted
    setOpening(false); setSource(null); goTo(null);
    button.current?.focus();
  }, [goTo]);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(null), 3500);
    return () => clearTimeout(t);
  }, [done]);

  async function open(file: File) {
    const mine = ++attempt.current;
    goTo("menu"); setOpening(true);
    try {
      const photo = await openPhoto(file);
      if (mine === attempt.current) edit(photo);
    } catch (e) {
      if (mine === attempt.current) setError(friendlyError(e instanceof PhotoError ? e.message : "unreadable_photo"));
    } finally { if (mine === attempt.current) setOpening(false); }
  }
  function edit(photo: HTMLCanvasElement) { setSource(photo); goTo("edit"); }

  function takePhoto() {
    // A computer ignores `capture` and would just open a file window.
    const computer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (computer && "mediaDevices" in navigator) goTo("camera"); else camera.current?.click();
  }
  function choose() {
    // Without HEIC in the list, iPhones convert their photos to JPEG for us.
    const ios = manualPlatform(navigator.userAgent, navigator.maxTouchPoints)?.startsWith("ios");
    if (library.current) library.current.accept = `image/jpeg,image/png,image/webp${ios ? "" : ",image/heic,image/heif"}`;
    library.current?.click();
  }

  /** One change at a time; on failure the screen stays as it was, ready to retry. */
  async function change(work: () => Promise<{ ok: true; data: AvatarRef | null } | { ok: false; error: string }>, message: string) {
    if (working.current) return;
    working.current = true;
    setBusy(true); setProgress(0); setError(null);
    let problem: string | null = null;
    try {
      const res = await work();
      if (res.ok) {
        if (res.data?.url) await preload(res.data.url);
        onChange(res.data);
      } else problem = res.error;
    } catch (e) {
      problem = friendlyError(e instanceof PhotoError ? e.message : "avatar_failed");
    } finally { working.current = false; setBusy(false); }
    if (problem) return setError(problem);
    setDone(message);
    close();
  }
  const save = (view: View) => change(async () => uploadAvatar(await renderAvatar(source!, view), setProgress), "Looking good. Your picture is saved.");
  const remove = () => change(deleteAvatar, "Picture removed.");

  const input = (ref: React.RefObject<HTMLInputElement | null>, id: string, capture?: "user") =>
    <input ref={ref} type="file" accept="image/*" capture={capture} className="hidden" aria-hidden tabIndex={-1} data-testid={id}
      onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void open(file); }} />;
  const row = (icon: IconName, label: string, onClick: () => void, danger = false) =>
    <button type="button" className={`setting-row ${danger ? "danger-row" : ""}`} disabled={opening} onClick={onClick}>
      <span className="setting-icon"><AppIcon name={icon} size={18} /></span><span className="min-w-0 flex-1 text-left">{label}</span></button>;

  return <>
    {input(library, "photo-library")}{input(camera, "photo-camera", "user")}
    <button ref={button} type="button" className="photo-button" onClick={() => goTo("menu")} aria-haspopup="dialog"
      aria-label={current ? "Change your profile picture" : "Add a profile picture"}>
      <Avatar name={me.name} seed={me.id} size={size} ring="var(--accent)" />
      <span className="photo-chip" aria-hidden><AppIcon name="camera" size={15} /></span>
    </button>

    <Sheet open={step === "menu"} onClose={close} title="Profile picture">
      <div className="photo-menu">
        {opening && <p role="status" className="small muted-2">Opening your photo…</p>}
        {error && <p role="alert" className="form-error">{error}</p>}
        {row("camera", "Take Photo", takePhoto)}
        {row("wins", "Choose from Library", choose)}
        {current && row("profile", "View Profile Picture", () => goTo("view"))}
        {current && row("trash", "Remove Photo", () => goTo("remove"), true)}
        <button type="button" className="btn-ghost" onClick={close}>Cancel</button>
      </div>
    </Sheet>
    <Sheet open={step === "remove"} onClose={close} title="Remove your picture?">
      <p className="small muted-2 mb-4">Friends will see your initial and color instead.</p>
      {error && <p role="alert" className="form-error mb-3">{error}</p>}
      <div className="photo-menu">
        <BusyButton busy={busy} label="Removing…" type="button" className="btn-ghost danger" disabled={busy} onClick={remove}>Remove picture</BusyButton>
        <button type="button" className="btn-ghost" disabled={busy} onClick={close}>Keep it</button>
      </div>
    </Sheet>
    {step === "camera" && <CameraCapture onCapture={edit} onClose={close} onLibrary={() => { goTo("menu"); choose(); }} />}
    {step === "edit" && source && <PhotoEditor source={source} busy={busy} progress={progress} error={error} onCancel={close} onSave={save} />}
    {step === "view" && current && <PictureViewer picture={current} onClose={close} />}
    {done && <Overlay><div className="toast-area" aria-live="polite"><p className="toast good" role="status">{done}</p></div></Overlay>}
  </>;
}

function PictureViewer({ picture, onClose }: { picture: AvatarRef; onClose: () => void }) {
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeButton.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return <Overlay><div className="photo-editor" role="dialog" aria-modal="true" aria-label="Your profile picture" onClick={onClose}>
    {/* eslint-disable-next-line @next/next/no-img-element -- authorized short-lived URL */}
    <img src={picture.url} alt="Your profile picture" className="photo-full" />
    <footer><button ref={closeButton} type="button" className="btn-ghost" onClick={onClose}>Close</button></footer>
  </div></Overlay>;
}

/** Have the new picture ready before showing it, but never hold things up for long. */
function preload(url: string) {
  const img = new Image();
  img.src = url;
  return Promise.race([img.decode().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 3000))]);
}

/** The same control for pages outside the tabbed app. */
export function StandaloneProfilePhoto({ me, avatars }: { me: { id: string; name: string }; avatars: AvatarMap | null }) {
  const store = useAvatarStore(avatars);
  return <AvatarContext.Provider value={store.avatars}>
    <ProfilePhoto me={me} size={72} onChange={(picture) => store.setOne(me.id, picture)} />
  </AvatarContext.Provider>;
}
