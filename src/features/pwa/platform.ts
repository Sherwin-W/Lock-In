export type ManualPlatform = "ios-safari" | "ios-browser" | "mac-safari" | "android-firefox";

/**
 * Browsers with no install event, where the user must use a menu.
 * Null means: nothing to explain (Chromium fires `beforeinstallprompt`
 * itself, others can't install).
 */
export function manualPlatform(ua: string, maxTouchPoints: number): ManualPlatform | null {
  // iPadOS reports itself as a Mac, but Macs have no touch screen.
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
  if (ios) return /CriOS|FxiOS|EdgiOS|OPiOS|OPT\//.test(ua) || !/Safari\//.test(ua) ? "ios-browser" : "ios-safari";
  if (/Android/.test(ua)) return /Firefox\//.test(ua) ? "android-firefox" : null;
  // Add to Dock arrived in Safari 17.
  const safari = /Macintosh/.test(ua) && !/Chrome|Chromium|Edg/.test(ua) && /Version\/(\d+).*Safari\//.exec(ua);
  return safari && Number(safari[1]) >= 17 ? "mac-safari" : null;
}
