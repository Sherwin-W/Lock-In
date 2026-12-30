// Browser-side calls to /api/avatar. XMLHttpRequest, because fetch can't report
// upload progress.
import { friendlyError, type ActionResult } from "@/lib/result";
import type { AvatarRef } from "./store";

const TIMEOUT_MS = 30_000;

function request<T>(method: "POST" | "DELETE", body: Blob | null, onProgress?: (fraction: number) => void) {
  return new Promise<ActionResult<T>>((resolve) => {
    const fail = (code: string) => resolve({ ok: false, error: friendlyError(code) });
    if (navigator.onLine === false) return fail("offline");
    const xhr = new XMLHttpRequest();
    xhr.open(method, "/api/avatar");
    xhr.timeout = TIMEOUT_MS;
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); };
    xhr.onerror = xhr.ontimeout = () => fail("connection_lost");
    xhr.onload = () => {
      try { resolve(JSON.parse(xhr.responseText)); } catch { fail("avatar_failed"); }
    };
    xhr.send(body);
  });
}

export const uploadAvatar = (picture: Blob, onProgress: (fraction: number) => void) =>
  request<AvatarRef>("POST", picture, onProgress);
export const deleteAvatar = () => request<null>("DELETE", null);
