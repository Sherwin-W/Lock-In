"use client";

import { useEffect, useState } from "react";

const BUILD_ID = process.env.APP_BUILD_ID;
const CHECK_EVERY_MS = 15 * 60 * 1000;

/** Registers the service worker and offers a refresh once a newer deployment is live. */
export function UpdateNotice() {
  const [updateReady, setUpdateReady] = useState(false);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;

    navigator.serviceWorker
      ?.register(`/sw.js?v=${BUILD_ID}`, { scope: "/", updateViaCache: "none" })
      .catch(() => {}); // The app works without it.

    async function check() {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/version.json", { cache: "no-store" });
        if (!res.ok) return;
        const { buildId } = await res.json();
        setUpdateReady(Boolean(buildId) && buildId !== BUILD_ID);
      } catch {
        // Offline: try again on the next trigger.
      }
    }

    check();
    const timer = setInterval(check, CHECK_EVERY_MS);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("online", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("online", check);
    };
  }, []);

  return (
    <div role="status" className="update-notice">
      {updateReady && (
        <div className="update-bar">
          <span className="text-sm font-semibold">Update available</span>
          <button type="button" onClick={() => window.location.reload()} className="btn-small btn-primary">
            Refresh
          </button>
        </div>
      )}
    </div>
  );
}
