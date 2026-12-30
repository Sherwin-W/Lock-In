"use client";

import { useState } from "react";
import { AvatarContext, useAvatar, type AvatarMap } from "./store";

const COLORS = ["#ff8a65", "#9b7bea", "#5fa8e8", "#f2b632", "#f07fae", "#58b67e", "#7c8cf8", "#e57373"];
/** A person's own colour, the same everywhere. */
export function colorFor(seed: string) {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
}

/**
 * Someone's picture, or their initial on their colour while it loads, if it
 * fails, or if they have none. `seed` is the user id; `badge` sits over the
 * bottom-right edge (e.g. a rank crest).
 */
export function Avatar({ name, seed, size = 44, ring, badge }: {
  name: string; seed: string; size?: number; ring?: string; badge?: React.ReactNode;
}) {
  const url = useAvatar(seed)?.url;
  const [state, setState] = useState<{ url: string; ok: boolean } | null>(null);
  const status = url && state?.url === url ? state.ok : null;
  // An image can finish before React attaches its handlers.
  const settle = (img: HTMLImageElement | null) => {
    if (img?.complete && url && status === null) setState({ url, ok: img.naturalWidth > 0 });
  };
  return <span className="avatar" style={{ width: size, height: size }}>
    <span className="avatar-face" aria-hidden style={{ fontSize: size * 0.42, background: status ? "none" : colorFor(seed),
      boxShadow: ring ? `0 0 0 3px var(--surface), 0 0 0 5px ${ring}` : undefined }}>
      {!status && (name.trim()[0] ?? "?").toUpperCase()}
      {/* eslint-disable-next-line @next/next/no-img-element -- authorized short-lived URL */}
      {url && status !== false && <img key={url} ref={settle} src={url} alt="" draggable={false} className="avatar-img" style={{ opacity: status ? 1 : 0 }}
        onLoad={() => setState({ url, ok: true })} onError={() => setState({ url, ok: false })} />}
    </span>
    {badge && <span className="avatar-badge">{badge}</span>}
  </span>;
}

/** Pictures for a server-rendered page. */
export function AvatarScope({ avatars, children }: { avatars: AvatarMap | null; children: React.ReactNode }) {
  return <AvatarContext.Provider value={avatars ?? {}}>{children}</AvatarContext.Provider>;
}
