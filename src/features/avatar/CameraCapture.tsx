"use client";

import { useEffect, useRef, useState } from "react";
import { AppIcon, Overlay } from "@/features/app/ui";
import { draw } from "./photo";

const PROBLEMS: Record<string, string> = {
  NotAllowedError: "Camera access is blocked. Allow it in your browser's site settings, or choose a photo instead.",
  NotFoundError: "No camera found. Choose a photo instead.",
  OverconstrainedError: "No camera found. Choose a photo instead.",
  NotReadableError: "Another app is using your camera. Close it and try again, or choose a photo instead.",
};

/** Webcam for computers. Phones use their own camera app (see ProfilePhoto). */
export function CameraCapture({ onCapture, onLibrary, onClose }: {
  onCapture: (photo: HTMLCanvasElement) => void; onLibrary: () => void; onClose: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let live = true;
    const stop = () => stream?.getTracks().forEach((t) => t.stop());
    navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 1280 } } })
      .then((s) => {
        stream = s;
        if (!live || !video.current) return stop(); // closed while asking
        video.current.srcObject = s;
      })
      .catch((e: unknown) => { if (live) setProblem(PROBLEMS[e instanceof DOMException ? e.name : ""] ?? "Couldn't start the camera. Choose a photo instead."); });
    return () => { live = false; stop(); };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function capture() {
    const v = video.current;
    if (v?.videoWidth) onCapture(draw(v, v.videoWidth, v.videoHeight, true)); // mirrored, like the preview
  }

  return <Overlay><div className="photo-editor" role="dialog" aria-modal="true" aria-labelledby="camera-title">
    <header><h2 id="camera-title">Take a photo</h2><p>{ready ? "Center your face in the circle." : problem ? "" : "Your browser may ask to use the camera."}</p></header>
    <div className="photo-stage">
      {problem ? <p role="alert" className="camera-problem"><AppIcon name="camera" size={30} />{problem}</p> : <>
        <video ref={video} autoPlay playsInline muted onLoadedData={() => setReady(true)} aria-label="Camera preview" />
        <span className="photo-ring" aria-hidden /></>}
    </div>
    <footer>
      <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
      {problem ? <button type="button" className="btn-solid" onClick={onLibrary}>Choose a photo</button>
        : <button type="button" className="btn-solid" disabled={!ready} onClick={capture}><AppIcon name="camera" size={18} />Capture</button>}
    </footer>
  </div></Overlay>;
}
