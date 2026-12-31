// Sends proof straight to storage. XMLHttpRequest, because fetch can't report
// upload progress.
import { abandonCheckin, finishCheckin, startCheckin } from "@/features/checkin/actions";
import type { LeagueSnapshot } from "@/lib/league-snapshot";
import { friendlyError, type ActionResult } from "@/lib/result";
import type { ReadyProof } from "./prepare";

/** No progress at all for this long means the connection is gone. */
const STALLED_MS = 30_000;

function put(url: string, body: Blob, type: string, onProgress: (sent: number) => void, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let timer: ReturnType<typeof setTimeout>;
    const alive = () => { clearTimeout(timer); timer = setTimeout(() => { xhr.abort(); fail(); }, STALLED_MS); };
    const stop = () => { xhr.abort(); end(); reject(new DOMException("cancelled", "AbortError")); };
    const end = () => { clearTimeout(timer); signal.removeEventListener("abort", stop); };
    const fail = (code = "connection_lost") => { end(); reject(new Error(code)); };
    if (signal.aborted) return reject(new DOMException("cancelled", "AbortError"));
    signal.addEventListener("abort", stop, { once: true });
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", type);
    xhr.setRequestHeader("cache-control", "max-age=3600");
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (e) => { alive(); onProgress(e.loaded); };
    xhr.onerror = () => fail();
    xhr.onload = () => { if (xhr.status >= 200 && xhr.status < 300) { end(); onProgress(body.size); resolve(); } else fail(xhr.status === 413 ? "video_too_big" : "upload_failed"); };
    alive();
    xhr.send(body);
  });
}

export type SendStage = { stage: "uploading"; progress: number } | { stage: "saving" };
export type SendResult = ActionResult<LeagueSnapshot> & { /** The answer got lost, so it may have been saved. */ unsure?: boolean };

/** One check-in, start to finish. Whatever arrived is removed again if it can't be completed. */
export async function sendCheckin(leagueId: string, habitId: string, proof: ReadyProof, onStage: (s: SendStage) => void, signal: AbortSignal): Promise<SendResult> {
  if (navigator.onLine === false) return { ok: false, error: friendlyError("offline") };
  let path: string | null = null;
  const drop = () => { if (path) void abandonCheckin(path).catch(() => {}); };
  try {
    onStage({ stage: "uploading", progress: 0 });
    const start = await startCheckin(leagueId, proof.kind);
    if (!start.ok) return start;
    path = start.data.file.path;
    const total = proof.file.size + proof.thumb.size, sent = [0, 0];
    const track = (i: number) => (n: number) => { sent[i] = n; onStage({ stage: "uploading", progress: Math.min(1, (sent[0] + sent[1]) / total) }); };
    // If one fails, stop the other as well.
    const both = new AbortController(), stop = () => both.abort();
    signal.addEventListener("abort", stop, { once: true });
    if (signal.aborted) stop();
    try {
      await Promise.all([
        put(start.data.thumb.url, proof.thumb, start.data.thumb.type, track(1), both.signal),
        put(start.data.file.url, proof.file, start.data.file.type, track(0), both.signal),
      ]);
    } catch (e) { both.abort(); throw e; } finally { signal.removeEventListener("abort", stop); }
  } catch (e) {
    drop();
    if (signal.aborted) throw new DOMException("cancelled", "AbortError");
    return { ok: false, error: friendlyError(e instanceof Error ? e.message : "") === friendlyError("") ? friendlyError("connection_lost") : friendlyError((e as Error).message) };
  }
  onStage({ stage: "saving" });
  try {
    return await finishCheckin(leagueId, habitId, path, { hash: proof.hash, takenLocal: proof.takenLocal, offsetMin: proof.offsetMin });
  } catch {
    return { ok: false, unsure: true, error: friendlyError("connection_lost") };
  }
}
