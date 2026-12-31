// Loaded only when someone picks a video. Uses the phone's own video hardware
// (WebCodecs) through mediabunny, which streams the file instead of loading it
// all into memory. The result is always H.264/AAC in an MP4: the one kind every
// phone and browser we support can play.
import {
  BlobSource, BufferTarget, CanvasSink, canEncodeAudio, canEncodeVideo, Conversion, Input, MP4, Mp4OutputFormat, Output, QTFF, WEBM,
} from "mediabunny";
import { fitVideo, MAX_VIDEO_MS, VIDEO, videoBitrate } from "./limits";
import { blobSource, readMp4, withoutNotes } from "./mp4";
import { hashFile, makeThumb, ProofError, takenAt, type PrepareOptions, type ReadyProof } from "./prepare";

export async function prepareVideo(file: File, { onProgress, signal, trim, live }: PrepareOptions): Promise<ReadyProof> {
  if (file.size > VIDEO.sourceBytes) throw new ProofError("video_source_too_big");
  // What the container itself says; null for WebM, or when it is damaged.
  const facts = await readMp4(blobSource(file)).catch(() => null);
  const input = new Input({ source: new BlobSource(file), formats: [MP4, QTFF, WEBM] });
  const stop = () => { throw new DOMException("cancelled", "AbortError"); };
  try {
    const track = await input.getPrimaryVideoTrack().catch(() => null);
    if (!track) throw new ProofError("invalid_video");
    const seconds = await input.computeDuration();
    if (!(seconds > 0)) throw new ProofError("invalid_video");
    if (seconds * 1000 > MAX_VIDEO_MS && !trim) throw new ProofError("video_too_long", seconds);
    if (signal?.aborted) stop();

    const taken = takenAt(live ? new Date() : facts?.recordedAt ?? null);
    const hash = await hashFile(file, signal);
    const width = await track.getDisplayWidth(), height = await track.getDisplayHeight();
    const size = fitVideo(width, height), keep = Math.min(seconds, VIDEO.maxSeconds);
    const bitrate = videoBitrate(keep);
    const codec = await track.getCodec();
    const rate = (await track.computePacketStats(60).catch(() => null))?.averagePacketRate ?? VIDEO.maxFps;

    // Small enough already: keep the pictures as they are, only repack the file.
    const small = codec === "avc" && size.width >= width && size.height >= height && rate <= VIDEO.maxFps + 2
      && (file.size * 8) / seconds <= bitrate * 1.25 + VIDEO.audioBitrate;
    const canShrink = small || (typeof VideoEncoder !== "undefined" && await track.canDecode().catch(() => false)
      && await canEncodeVideo("avc", { ...size, bitrate }).catch(() => false));

    let result: Blob, silent = false;
    if (canShrink) {
      const target = new BufferTarget();
      const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target });
      const audioOk = await canEncodeAudio("aac", { bitrate: VIDEO.audioBitrate }).catch(() => false);
      const conversion = await Conversion.init({
        input, output, tracks: "primary", tags: {}, // no tags: nothing about the place or the phone
        trim: { start: 0, end: keep },
        video: small && !trim ? { codec: "avc" } : { codec: "avc", ...size, fit: "fill", bitrate, frameRate: Math.min(VIDEO.maxFps, Math.max(1, Math.round(rate))), allowTransformationMetadata: false },
        audio: { codec: "aac", ...(audioOk ? { bitrate: VIDEO.audioBitrate, numberOfChannels: 2 } : {}) },
      });
      if (!conversion.isValid || !conversion.utilizedTracks.some((t) => t.type === "video")) throw new ProofError("video_unsupported");
      silent = conversion.discardedTracks.some((d) => d.track.type === "audio");
      conversion.onProgress = (p) => onProgress?.(Math.min(1, p));
      const abort = () => { void conversion.cancel(); };
      signal?.addEventListener("abort", abort, { once: true });
      try { await conversion.execute(); } finally { signal?.removeEventListener("abort", abort); }
      if (!target.buffer) throw new ProofError("invalid_video");
      result = new Blob([target.buffer], { type: "video/mp4" });
    } else {
      // An older browser can still send a clip that already fits, minus its notes.
      const fits = facts && !facts.fragmented && facts.videoCodec.startsWith("avc") && (!facts.audioCodec || facts.audioCodec === "mp4a")
        && facts.durationMs <= MAX_VIDEO_MS && file.size <= VIDEO.hardBytes
        && Math.max(facts.width, facts.height) <= VIDEO.longEdge && Math.min(facts.width, facts.height) <= VIDEO.shortEdge;
      const plain = fits ? await withoutNotes(file) : null;
      if (!plain) throw new ProofError("video_unsupported");
      result = plain;
    }
    if (result.size > VIDEO.hardBytes) throw new ProofError("video_too_big");
    // Check the finished file the way the server will, so nobody uploads a broken one.
    const made = await readMp4(blobSource(result));
    if (!made || made.durationMs < 1 || made.durationMs > MAX_VIDEO_MS) throw new ProofError("invalid_video");
    return { kind: "video", file: result, thumb: await poster(result, made.durationMs), hash, ...taken, durationMs: made.durationMs, silent };
  } catch (e) {
    if (signal?.aborted) stop();
    if (e instanceof ProofError || (e instanceof DOMException && e.name === "AbortError")) throw e;
    throw new ProofError("invalid_video");
  } finally { input.dispose(); }
}

/** A still from the finished clip, a moment in. Failing here also means it wouldn't have played. */
async function poster(video: Blob, durationMs: number): Promise<Blob> {
  const at = Math.min(0.6, durationMs / 2000);
  if (typeof VideoDecoder !== "undefined") {
    const input = new Input({ source: new BlobSource(video), formats: [MP4] });
    try {
      const track = await input.getPrimaryVideoTrack();
      const frame = track && await track.canDecode() ? await new CanvasSink(track).getCanvas(at + await track.getFirstTimestamp()) : null;
      if (frame) return await makeThumb(frame.canvas, frame.canvas.width, frame.canvas.height);
    } catch { /* try the player instead */ } finally { input.dispose(); }
  }
  const url = URL.createObjectURL(video);
  const player = Object.assign(document.createElement("video"), { muted: true, playsInline: true, preload: "auto" });
  try {
    const ready = (event: string) => new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => reject(new ProofError("invalid_video")), 8000);
      player.addEventListener(event, () => { clearTimeout(t); resolve(); }, { once: true });
      player.addEventListener("error", () => { clearTimeout(t); reject(new ProofError("invalid_video")); }, { once: true });
    });
    const loaded = ready("loadeddata");
    player.src = url;
    await loaded;
    const seeked = ready("seeked");
    player.currentTime = at;
    await seeked;
    return await makeThumb(player, player.videoWidth, player.videoHeight);
  } finally { player.removeAttribute("src"); player.load(); URL.revokeObjectURL(url); }
}
