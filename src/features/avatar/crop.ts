import type { Size } from "./image-bytes";

/**
 * Where the photo sits behind the crop circle. x/y are the photo's centre
 * relative to the crop's centre, in crop widths, so a view means the same thing
 * on any screen and in the saved file. zoom 1 = the short side just fits.
 */
export type View = { x: number; y: number; zoom: number; turns: 0 | 1 | 2 | 3 };

export const START: View = { x: 0, y: 0, zoom: 1, turns: 0 };
export const MAX_ZOOM = 4;

/** Keep the crop fully covered by the photo. */
export function clampView(view: View, image: Size): View {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, view.zoom));
  const [w, h] = view.turns % 2 ? [image.height, image.width] : [image.width, image.height];
  const short = Math.min(w, h);
  const limit = (side: number, v: number) => {
    const spare = ((side / short) * zoom - 1) / 2;
    return Math.min(spare, Math.max(-spare, v)) || 0;
  };
  return { ...view, zoom, x: limit(w, view.x), y: limit(h, view.y) };
}

export const moveBy = (view: View, dx: number, dy: number, image: Size) =>
  clampView({ ...view, x: view.x + dx, y: view.y + dy }, image);

/** Zoom while keeping the point under (fx, fy) in place: the pinch or cursor position. */
export function zoomTo(view: View, target: number, image: Size, fx = 0, fy = 0): View {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, target));
  const k = zoom / view.zoom;
  return clampView({ ...view, zoom, x: fx - (fx - view.x) * k, y: fy - (fy - view.y) * k }, image);
}

/** A quarter turn clockwise about the crop's centre. */
export const rotate = (view: View, image: Size) =>
  clampView({ ...view, x: -view.y, y: view.x, turns: ((view.turns + 1) % 4) as View["turns"] }, image);

/** Pixels per side for the saved picture: never more than the crop really holds. */
export const outputEdge = (view: View, image: Size, max: number) =>
  Math.max(1, Math.min(max, Math.round(Math.min(image.width, image.height) / view.zoom)));

/** Draws both the preview and the saved file, which is why they match. */
export function drawView(ctx: CanvasRenderingContext2D, source: HTMLCanvasElement, view: View, edge: number) {
  const scale = (edge / Math.min(source.width, source.height)) * view.zoom;
  ctx.save();
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, edge, edge);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.translate(edge * (0.5 + view.x), edge * (0.5 + view.y));
  ctx.rotate((view.turns * Math.PI) / 2);
  ctx.scale(scale, scale);
  ctx.drawImage(source, -source.width / 2, -source.height / 2);
  ctx.restore();
}
