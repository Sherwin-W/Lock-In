"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { navigation } from "./nav-progress";

/** Quick page changes never show the bar at all. */
const WAIT_MS = 180;
/** Matches .nav-progress.done in app.css. */
const FADE_MS = 220;
/** A page change that never reports back must not leave the bar running. */
const GIVE_UP_MS = 20_000;

/** The one loading bar: a thin line along the very top of the screen while a page is on its way. */
export function NavProgress() {
  const busy = useSyncExternalStore(navigation.subscribe, navigation.busy, () => false);
  const [state, setState] = useState<"off" | "on" | "done">("off");
  useEffect(() => {
    if (busy) {
      const show = setTimeout(() => setState("on"), WAIT_MS);
      const stop = setTimeout(() => setState("done"), GIVE_UP_MS);
      return () => { clearTimeout(show); clearTimeout(stop); };
    }
    setState((s) => (s === "on" ? "done" : s));
  }, [busy]);
  useEffect(() => {
    if (state !== "done") return;
    const t = setTimeout(() => setState("off"), FADE_MS);
    return () => clearTimeout(t);
  }, [state]);
  return <div className={`nav-progress ${state}`} role="status" aria-live="polite">
    {state === "on" && <span className="sr-only">Loading…</span>}
  </div>;
}
