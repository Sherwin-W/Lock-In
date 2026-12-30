"use client";

import { createContext, useCallback, useContext, useState } from "react";

/** A picture's storage path (new for every upload) and a short-lived URL for it. */
export type AvatarRef = { path: string; url: string };
/** User id -> picture. People without one are absent. */
export type AvatarMap = Record<string, AvatarRef>;
type Held = Record<string, AvatarRef & { at: number }>;

/** URLs last an hour; swap them well before that. */
const KEEP_URL_MS = 40 * 60_000;

/** Take the latest pictures, but keep a working URL so nothing reloads needlessly. */
export function reconcile(held: Held, latest: AvatarMap, now: number): Held {
  const next: Held = {};
  for (const [id, ref] of Object.entries(latest)) {
    const old = held[id];
    next[id] = old?.url && old.path === ref.path && now - old.at < KEEP_URL_MS ? old : { ...ref, at: now };
  }
  return next;
}

export const AvatarContext = createContext<AvatarMap>({});
export const useAvatar = (userId: string): AvatarRef | undefined => useContext(AvatarContext)[userId];

/** Pictures for one screen. null (couldn't load them) leaves the current ones alone. */
export function useAvatarStore(initial: AvatarMap | null) {
  const [avatars, setAvatars] = useState<Held>(() => reconcile({}, initial ?? {}, Date.now()));
  const merge = useCallback((latest: AvatarMap | null) => {
    if (latest) setAvatars((held) => reconcile(held, latest, Date.now()));
  }, []);
  const setOne = useCallback((id: string, ref: AvatarRef | null) => setAvatars((held) => {
    const next = { ...held };
    if (ref) next[id] = { ...ref, at: Date.now() }; else delete next[id];
    return next;
  }), []);
  return { avatars, merge, setOne };
}
