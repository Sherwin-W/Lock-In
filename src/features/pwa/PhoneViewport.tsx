"use client";

import { useEffect, useState } from "react";
import { AppIcon } from "@/features/app/ui";
import { isSidewaysPhone, keyboardInsets } from "./upright";

type Lockable = ScreenOrientation & { lock?: (o: string) => Promise<void> };

/**
 * Keeps the app steady on a phone:
 *  - while the keyboard is up, --seen-top/--seen-bottom say which part of the
 *    screen is still visible, so chats and sheets stay above it;
 *  - asks for upright mode where that is allowed (installed Android apps);
 *    elsewhere, a phone held sideways gets a small note it can dismiss.
 */
export function PhoneViewport() {
  const [sideways, setSideways] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const root = document.documentElement;
    const update = () => {
      const covered = keyboardInsets(window.innerHeight, view);
      if (covered) {
        root.dataset.keyboard = "";
        root.style.setProperty("--seen-top", `${covered.top}px`);
        root.style.setProperty("--seen-bottom", `${covered.bottom}px`);
      } else {
        delete root.dataset.keyboard;
        root.style.removeProperty("--seen-top");
        root.style.removeProperty("--seen-bottom");
      }
    };
    view.addEventListener("resize", update);
    view.addEventListener("scroll", update);
    return () => { view.removeEventListener("resize", update); view.removeEventListener("scroll", update); };
  }, []);

  useEffect(() => {
    const screenWay = window.screen.orientation as Lockable | undefined;
    // Only installed apps may lock; everyone else refuses, which is fine.
    if (window.matchMedia("(display-mode: standalone)").matches) {
      try { void screenWay?.lock?.("portrait")?.catch(() => {}); } catch { /* not available */ }
    }
    const look = () => setSideways(isSidewaysPhone({
      type: screenWay?.type, angle: screenWay?.angle ?? (window as { orientation?: number }).orientation,
      touchOnly: window.matchMedia("(hover: none) and (pointer: coarse)").matches,
      shortSide: Math.min(window.screen.width, window.screen.height),
    }));
    look();
    screenWay?.addEventListener?.("change", look);
    window.addEventListener("orientationchange", look);
    return () => { screenWay?.removeEventListener?.("change", look); window.removeEventListener("orientationchange", look); };
  }, []);

  if (!sideways || dismissed) return null;
  return <div className="upright" role="status">
    <AppIcon name="rotate" size={18} />Lock In is easier upright
    <button type="button" aria-label="Dismiss" onClick={() => setDismissed(true)}><AppIcon name="close" size={16} /></button>
  </div>;
}
