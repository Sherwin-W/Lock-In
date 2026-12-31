// The rules behind the app's touch gestures, kept apart from the DOM so they
// can be tested on their own.

/** A finger has to travel this far before it counts as a drag, not a tap. */
export const ACTIVATE_PX = 8;
/** Letting go past this share of a sheet's height closes it. */
export const DISMISS_SHARE = 0.25;
/** So does a flick this fast (px per ms), after at least FLICK_MIN_PX. */
export const FLICK_SPEED = 0.45;
export const FLICK_MIN_PX = 24;
/** How long a released sheet or photo takes to settle. */
export const SETTLE_MS = 240;

/** Pulling the wrong way gives a little, then stops. */
export const resist = (px: number, limit = 36) => Math.sign(px) * limit * (1 - Math.exp(-Math.abs(px) / (limit * 3)));

/** Where a sheet sits for a finger that moved this far: with the finger downwards, barely upwards. */
export const sheetOffset = (dy: number) => (dy >= 0 ? dy : resist(dy, 24));

/** Close, or go back to where it was? */
export function dismisses(distance: number, size: number, speed: number) {
  if (distance <= 0) return false;
  if (speed <= -FLICK_SPEED / 2) return false; // on its way back up
  return distance > size * DISMISS_SHARE || (speed >= FLICK_SPEED && distance >= FLICK_MIN_PX);
}

/** Next (1), previous (-1) or stay (0) for a sideways swipe that moved dx (negative = to the left). */
export function swipeStep(dx: number, width: number, speed: number): -1 | 0 | 1 {
  const far = Math.abs(dx) > width * DISMISS_SHARE;
  const fast = Math.abs(speed) >= FLICK_SPEED && Math.abs(dx) >= FLICK_MIN_PX && Math.sign(speed) === Math.sign(dx);
  return far || fast ? (dx < 0 ? 1 : -1) : 0;
}

/** Speed over the last moments of a movement, so a pause before letting go counts as slow. */
export class Speed {
  private points: { at: number; v: number }[] = [];
  add(v: number, at: number) {
    this.points.push({ v, at });
    while (this.points.length > 2 && at - this.points[0].at > 90) this.points.shift();
  }
  /** px per ms */
  at(now: number) {
    const first = this.points[0], last = this.points[this.points.length - 1];
    if (!first || last === first || now - last.at > 90) return 0;
    return (last.v - first.v) / Math.max(1, last.at - first.at);
  }
}

export type Zoom = { scale: number; x: number; y: number };
export const MAX_ZOOM = 4;
export const DOUBLE_TAP_ZOOM = 2.5;
type Box = { width: number; height: number };

/** Keep a zoomed picture covering the screen: no dragging it out of view. */
export function clampZoom(z: Zoom, media: Box, stage: Box): Zoom {
  const scale = Math.min(MAX_ZOOM, Math.max(1, z.scale));
  const mx = Math.max(0, (media.width * scale - stage.width) / 2);
  const my = Math.max(0, (media.height * scale - stage.height) / 2);
  return { scale, x: Math.min(mx, Math.max(-mx, z.x)), y: Math.min(my, Math.max(-my, z.y)) };
}

/** Zoom so that the point under the fingers stays there. (px, py) is measured from the middle of the screen. */
export function zoomAt(z: Zoom, scale: number, px: number, py: number): Zoom {
  const next = Math.min(MAX_ZOOM, Math.max(1, scale));
  const k = next / z.scale;
  return { scale: next, x: px - (px - z.x) * k, y: py - (py - z.y) * k };
}
