import { describe, expect, it } from "vitest";
import { clampView, MAX_ZOOM, moveBy, outputEdge, rotate, START, zoomTo } from "./crop";

const wide = { width: 2000, height: 1000 };

describe("crop", () => {
  it("never shows past the photo's edge", () => {
    expect(moveBy(START, 5, 5, wide)).toMatchObject({ x: 0.5, y: 0 });
    expect(moveBy({ ...START, zoom: 2 }, -5, -5, wide)).toMatchObject({ x: -1.5, y: -0.5 });
    expect(clampView({ ...START, zoom: 99 }, wide).zoom).toBe(MAX_ZOOM);
    expect(clampView({ ...START, zoom: 0.1 }, wide).zoom).toBe(1);
  });
  it("zooms around the fingers", () => {
    const z = zoomTo(START, 2, wide, 0.25, -0.1);
    // The photo point under (0.25, -0.1) hasn't moved.
    expect((0.25 - z.x) / z.zoom).toBeCloseTo(0.25);
    expect((-0.1 - z.y) / z.zoom).toBeCloseTo(-0.1);
  });
  it("turns about the crop's centre and is back after four", () => {
    const start = moveBy({ ...START, zoom: 2 }, 0.3, 0.2, wide);
    const once = rotate(start, wide);
    expect(once).toMatchObject({ x: -0.2, y: 0.3, turns: 1 });
    expect(rotate(rotate(rotate(once, wide), wide), wide)).toEqual(start);
  });
  it("saves at most 512px and never enlarges", () => {
    expect(outputEdge(START, wide, 512)).toBe(512);
    expect(outputEdge({ ...START, zoom: 4 }, wide, 512)).toBe(250);
    expect(outputEdge(START, { width: 100, height: 300 }, 512)).toBe(100);
  });
});
