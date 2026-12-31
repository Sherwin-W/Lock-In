"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AppIcon, Sheet, type IconName } from "@/features/app/ui";
import { VIDEO } from "@/features/media/limits";
import { prepareProof, ProofError, type ReadyProof } from "@/features/media/prepare";
import type { SendStage } from "@/features/media/upload";
import { friendlyError } from "@/lib/result";
import { canRecord, ProofCamera } from "./ProofCamera";

type Step =
  | { at: "choose" }
  | { at: "camera"; mode: "photo" | "video" }
  | { at: "preparing"; video: boolean; progress: number | null }
  | { at: "long"; file: File; seconds: number }
  | { at: "preview"; proof: ReadyProof }
  | { at: "sending"; proof: ReadyProof; stage: SendStage };

const size = (bytes: number) => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** Pick or take a photo or short video, look at it, then check in with it. */
export function ProofSheet({ label, onSend, onClose }: {
  label: string;
  /** Sends it. Resolves to an error to show, or null when it's done (the sheet then closes itself). */
  onSend: (proof: ReadyProof, onStage: (s: SendStage) => void, signal: AbortSignal) => Promise<string | null>;
  onClose: () => void;
}) {
  const [step, setStep] = useState<Step>({ at: "choose" });
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const work = useRef<AbortController | null>(null);
  const photo = useRef<HTMLInputElement>(null), video = useRef<HTMLInputElement>(null), library = useRef<HTMLInputElement>(null);
  const saving = step.at === "sending" && step.stage.stage === "saving";
  const proof = step.at === "preview" || step.at === "sending" ? step.proof : null;

  // One address for the preview, handed back when it's no longer shown.
  const file = proof?.file;
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => { setPreview(null); URL.revokeObjectURL(url); };
  }, [file]);
  useEffect(() => () => work.current?.abort(), []);

  const close = useCallback(() => {
    if (saving) return; // too late to take back: it is being saved right now
    work.current?.abort();
    onClose();
  }, [saving, onClose]);

  async function open(picked: File, more: { trim?: boolean; live?: boolean } = {}) {
    work.current?.abort();
    const mine = work.current = new AbortController();
    const isVideo = picked.type.startsWith("video/") || /\.(mov|mp4|m4v|webm)$/i.test(picked.name);
    setError(null); setStep({ at: "preparing", video: isVideo, progress: null });
    try {
      const ready = await prepareProof(picked, { ...more, signal: mine.signal,
        onProgress: (p) => { if (work.current === mine) setStep({ at: "preparing", video: isVideo, progress: p }); } });
      if (work.current === mine) setStep({ at: "preview", proof: ready });
    } catch (e) {
      if (work.current !== mine || mine.signal.aborted) return;
      if (e instanceof ProofError && e.message === "video_too_long" && e.seconds) return setStep({ at: "long", file: picked, seconds: e.seconds });
      setError(friendlyError(e instanceof ProofError ? e.message : isVideo ? "invalid_video" : "unreadable_photo"));
      setStep({ at: "choose" });
    }
  }

  async function send(ready: ReadyProof) {
    if (step.at === "sending") return;
    const mine = work.current = new AbortController();
    setError(null); setStep({ at: "sending", proof: ready, stage: { stage: "uploading", progress: 0 } });
    try {
      const problem = await onSend(ready, (stage) => { if (work.current === mine) setStep({ at: "sending", proof: ready, stage }); }, mine.signal);
      if (work.current !== mine) return;
      if (problem === null) return onClose();
      setError(problem); setStep({ at: "preview", proof: ready });
    } catch {
      if (work.current !== mine) return;
      setStep({ at: "preview", proof: ready });
      if (!mine.signal.aborted) setError(friendlyError("connection_lost"));
    }
  }

  /** Phones open their own camera; computers get ours. */
  function camera(mode: "photo" | "video") {
    const computer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (computer && canRecord()) { setError(null); setStep({ at: "camera", mode }); } else (mode === "photo" ? photo : video).current?.click();
  }
  const input = (ref: React.RefObject<HTMLInputElement | null>, accept: string, id: string, capture?: "environment") =>
    <input ref={ref} type="file" accept={accept} capture={capture} className="hidden" aria-hidden tabIndex={-1} data-testid={id}
      onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void open(f); }} />;
  const row = (icon: IconName, title: string, note: string, onClick: () => void) =>
    <button type="button" className="setting-row" onClick={onClick}><span className="setting-icon"><AppIcon name={icon} size={18} /></span>
      <span className="min-w-0 flex-1 text-left"><strong className="block">{title}</strong><small className="muted-2">{note}</small></span></button>;

  return <>
    {input(photo, "image/*", "proof-photo", "environment")}{input(video, "video/*", "proof-video", "environment")}{input(library, "image/*,video/*", "proof-library")}
    <Sheet open={step.at !== "camera"} onClose={close} title={label}>
      <div className="proof-sheet">
        {error && <p role="alert" className="form-error">{error}</p>}
        {step.at === "choose" && <>
          {row("camera", "Take Photo", "Opens your camera", () => camera("photo"))}
          {row("video", "Record Video", `Up to ${VIDEO.maxSeconds} seconds`, () => camera("video"))}
          {row("wins", "Choose from Library", `A photo, or a video of up to ${VIDEO.maxSeconds} seconds`, () => library.current?.click())}
          <p className="tiny muted-2 text-center">We shrink it on your phone and leave out the location. Only your league sees it.</p>
          <button type="button" className="btn-ghost" onClick={close}>Cancel</button>
        </>}
        {step.at === "preparing" && <div className="proof-busy" role="status">
          <span className="spinner" aria-hidden />
          <strong>{step.video ? "Getting your video ready" : "Getting your photo ready"}</strong>
          {step.progress !== null && <span className="progress" role="progressbar" aria-label="Preparing" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(step.progress * 100)}><span style={{ width: `${step.progress * 100}%` }} /></span>}
          <button type="button" className="btn-ghost" onClick={() => { work.current?.abort(); setStep({ at: "choose" }); }}>Cancel</button>
        </div>}
        {step.at === "long" && <>
          <p>This video is {Math.round(step.seconds)} seconds long. Check-ins can be up to {VIDEO.maxSeconds}.</p>
          <button type="button" className="btn-solid" onClick={() => void open(step.file, { trim: true })}>Use the first {VIDEO.maxSeconds} seconds</button>
          <button type="button" className="btn-ghost" onClick={() => setStep({ at: "choose" })}>Choose something else</button>
        </>}
        {proof && <>
          <div className="proof-preview">{preview && (proof.kind === "video"
            ? <video src={preview} controls muted playsInline preload="metadata" aria-label="Your video" />
            // eslint-disable-next-line @next/next/no-img-element -- a file on this device
            : <img src={preview} alt="Your photo" />)}</div>
          {step.at === "preview" ? <>
            <p className="small muted-2 text-center">{proof.durationMs ? `${Math.max(1, Math.round(proof.durationMs / 1000))} seconds · ` : ""}{size(proof.file.size)}{proof.silent ? " · this browser can't keep the sound" : ""}</p>
            <button type="button" className="btn-solid" onClick={() => void send(proof)}>{error ? "Try again" : "Check in"}</button>
            <div className="flex gap-2"><button type="button" className="btn-ghost" onClick={() => { setError(null); setStep({ at: "choose" }); }}>Replace</button>
              <button type="button" className="btn-ghost" onClick={close}>Cancel</button></div>
          </> : step.at === "sending" && <div className="proof-busy" role="status">
            <strong>{step.stage.stage === "saving" ? "Checking in…" : "Sending…"}</strong>
            {step.stage.stage === "uploading" && <span className="progress" role="progressbar" aria-label="Upload" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(step.stage.progress * 100)}><span style={{ width: `${step.stage.progress * 100}%` }} /></span>}
            <button type="button" className="btn-ghost" disabled={saving} onClick={() => work.current?.abort()}>Stop</button>
          </div>}
        </>}
      </div>
    </Sheet>
    {step.at === "camera" && <ProofCamera mode={step.mode} onClose={() => setStep({ at: "choose" })} onTaken={(f) => void open(f, { live: true })} />}
  </>;
}
