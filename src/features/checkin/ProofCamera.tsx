"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AppIcon, Overlay } from "@/features/app/ui";
import { VIDEO } from "@/features/media/limits";

const TYPES = ["video/mp4;codecs=avc1.42E01F,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"];
export const canRecord = () => typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

/** Camera for computers, where a file button can't open one. Phones use their own camera app. */
export function ProofCamera({ mode, onTaken, onClose }: { mode: "photo" | "video"; onTaken: (file: File) => void; onClose: () => void }) {
  const view = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [since, setSince] = useState<number | null>(null);
  const [now, setNow] = useState(0);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const video = { facingMode: "environment", width: { ideal: VIDEO.longEdge }, height: { ideal: VIDEO.shortEdge }, frameRate: { ideal: VIDEO.maxFps, max: VIDEO.maxFps } };
        const s = mode === "photo" ? await navigator.mediaDevices.getUserMedia({ video })
          // No microphone, or not allowed to use it: a silent video still counts.
          : await navigator.mediaDevices.getUserMedia({ video, audio: true }).catch(() => navigator.mediaDevices.getUserMedia({ video }));
        if (!live) { s.getTracks().forEach((t) => t.stop()); return; }
        stream.current = s;
        if (view.current) { view.current.srcObject = s; await view.current.play().catch(() => {}); }
        setReady(true);
      } catch (e) {
        if (live) setProblem((e as Error).name === "NotAllowedError" ? "Allow the camera in your browser to use it here, or choose a file instead." : "No camera is available here. Choose a file instead.");
      }
    })();
    return () => {
      live = false;
      const r = recorder.current;
      if (r && r.state !== "inactive") { r.onstop = null; r.stop(); }
      stream.current?.getTracks().forEach((t) => t.stop());
    };
  }, [mode]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopImmediatePropagation(); onClose(); } };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const stop = useCallback(() => { if (recorder.current?.state === "recording") recorder.current.stop(); }, []);
  useEffect(() => {
    if (since === null) return;
    const tick = setInterval(() => setNow(performance.now()), 200);
    const end = setTimeout(stop, VIDEO.maxSeconds * 1000 - 100);
    return () => { clearInterval(tick); clearTimeout(end); };
  }, [since, stop]);

  function photo() {
    const v = view.current!;
    const c = Object.assign(document.createElement("canvas"), { width: v.videoWidth, height: v.videoHeight });
    c.getContext("2d")!.drawImage(v, 0, 0);
    c.toBlob((b) => { if (b) onTaken(new File([b], "photo.jpg", { type: "image/jpeg" })); }, "image/jpeg", 0.92);
  }
  function record() {
    const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
    const r = new MediaRecorder(stream.current!, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 3_000_000 });
    const parts: Blob[] = [];
    r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    r.onstop = () => { setSince(null); onTaken(new File(parts, "clip", { type: r.mimeType.split(";")[0] })); };
    recorder.current = r;
    r.start();
    setSince(performance.now()); setNow(performance.now());
  }
  const seconds = since === null ? 0 : Math.max(0, (now - since) / 1000);

  return <Overlay><div className="viewer proof-camera" role="dialog" aria-modal="true" aria-label={mode === "photo" ? "Take a photo" : "Record a video"}>
    <div className="viewer-top"><strong className="flex-1" role="timer">{mode === "photo" ? "Take a photo" : since === null ? `Up to ${VIDEO.maxSeconds} seconds` : `${Math.floor(seconds)} / ${VIDEO.maxSeconds} s`}</strong>
      <button type="button" className="icon-btn light" onClick={onClose} aria-label="Close camera"><AppIcon name="close" /></button></div>
    <div className="proof-camera-view">
      {problem ? <p className="camera-problem" role="alert">{problem}<button type="button" className="pill-btn" onClick={onClose}>Back</button></p>
        : <video ref={view} muted playsInline autoPlay />}
    </div>
    <div className="proof-camera-foot">{!problem && (since === null
      ? <button type="button" className={`shutter ${mode}`} disabled={!ready} onClick={mode === "photo" ? photo : record} aria-label={mode === "photo" ? "Take photo" : "Start recording"} />
      : <button type="button" className="shutter video on" onClick={stop} aria-label="Stop recording" />)}</div>
  </div></Overlay>;
}
