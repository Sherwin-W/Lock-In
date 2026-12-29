"use client";

import { useEffect, useState } from "react";
import { manualPlatform, type ManualPlatform } from "./platform";

type InstallEvent = Event & { prompt(): Promise<unknown> };

const DISMISSED_KEY = "lock-in:install-dismissed";

const STEPS: Record<ManualPlatform, string[]> = {
  "ios-safari": ["Tap the Share button (it may be under the ••• menu).", "Choose Add to Home Screen.", "Tap Add."],
  "ios-browser": [
    "Tap the Share button, then Add to Home Screen.",
    "Don't see it? Open this page in Safari and try there.",
  ],
  "mac-safari": ["In the menu bar, open File.", "Choose Add to Dock, then Add."],
  "android-firefox": ["Open the browser menu (⋮).", "Tap Install, or Add to Home screen."],
};

// The event can fire before React hydrates, so listen as soon as this file loads.
let earlyEvent: InstallEvent | null = null;
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    earlyEvent = e as InstallEvent;
  });
}

const standalone = () => window.matchMedia("(display-mode: standalone)");
const isInstalled = () =>
  standalone().matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

function wasDismissed() {
  try {
    return localStorage.getItem(DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * Chromium: shown only once the browser offers installation, which it doesn't
 * do when the app is already installed. Elsewhere: manual steps.
 */
export function InstallPrompt() {
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null);
  const [manual, setManual] = useState<ManualPlatform | null>(null);

  useEffect(() => {
    if (isInstalled() || wasDismissed()) return;
    setInstallEvent(earlyEvent);
    setManual(manualPlatform(navigator.userAgent, navigator.maxTouchPoints));

    const onOffer = (e: Event) => setInstallEvent(e as InstallEvent);
    const hide = () => {
      earlyEvent = null;
      setInstallEvent(null);
      setManual(null);
    };
    const mode = standalone();
    const onMode = () => mode.matches && hide();
    window.addEventListener("beforeinstallprompt", onOffer);
    window.addEventListener("appinstalled", hide);
    mode.addEventListener("change", onMode);
    return () => {
      window.removeEventListener("beforeinstallprompt", onOffer);
      window.removeEventListener("appinstalled", hide);
      mode.removeEventListener("change", onMode);
    };
  }, []);

  if (!installEvent && !manual) return null;

  async function install() {
    // Each event can be used once; the browser sends a new one if it may ask again.
    const event = installEvent;
    earlyEvent = null;
    setInstallEvent(null);
    await event?.prompt();
  }

  function dismiss() {
    try {
      localStorage.setItem(DISMISSED_KEY, "1");
    } catch {
      // Storage blocked: hide for this visit only.
    }
    setInstallEvent(null);
    setManual(null);
  }

  return (
    <section aria-labelledby="install-heading" className="card">
      <h2 id="install-heading" className="text-lg font-bold">
        Install Lock In
      </h2>
      {installEvent ? (
        <p className="mt-1 text-sm text-slate-300">Add it to your device and open it like any other app.</p>
      ) : (
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-300">
          {manual && STEPS[manual].map((step) => <li key={step}>{step}</li>)}
        </ol>
      )}
      <div className="mt-4 flex gap-2">
        {installEvent && (
          <button type="button" onClick={install} className="btn-small btn-lime">
            Install
          </button>
        )}
        <button type="button" onClick={dismiss} className="btn-small">
          Not now
        </button>
      </div>
    </section>
  );
}
