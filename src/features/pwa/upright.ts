type Look = { type?: string; angle?: number; touchOnly: boolean; shortSide: number };

/**
 * Is this a phone held sideways? Asks the screen itself, never the window's
 * shape: an open keyboard makes the window wide and short too. Computers,
 * tablets and small desktop windows never count.
 */
export function isSidewaysPhone({ type, angle, touchOnly, shortSide }: Look) {
  if (!touchOnly || shortSide > 520) return false;
  if (type) return type.startsWith("landscape");
  return angle === 90 || angle === -90 || angle === 270;
}

/** How much of the window the keyboard covers, or null when it is closed (or someone is zoomed in). */
export function keyboardInsets(windowHeight: number, view: { height: number; offsetTop: number; scale: number }) {
  if (view.scale > 1.02 || windowHeight - view.height < 120) return null;
  return { top: Math.round(view.offsetTop), bottom: Math.max(0, Math.round(windowHeight - view.height - view.offsetTop)) };
}
