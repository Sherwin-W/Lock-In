import { describe, expect, it } from "vitest";
import { clampZoom, dismisses, resist, sheetOffset, Speed, swipeStep, zoomAt } from "./gesture";

describe("closing a sheet", () => {
  it("closes past a quarter of its height, however slowly", () => {
    expect(dismisses(101, 400, 0)).toBe(true);
    expect(dismisses(99, 400, 0)).toBe(false);
  });
  it("closes on a quick flick, but not on a twitch", () => {
    expect(dismisses(40, 400, 0.9)).toBe(true);
    expect(dismisses(10, 400, 0.9)).toBe(false);
  });
  it("stays open when the finger was moving back up", () => expect(dismisses(150, 400, -0.6)).toBe(false));
  it("follows the finger down and resists it upwards", () => {
    expect(sheetOffset(120)).toBe(120);
    expect(sheetOffset(-300)).toBeGreaterThan(-25);
    expect(sheetOffset(-300)).toBeLessThan(0);
    expect(Math.abs(resist(500))).toBeLessThanOrEqual(36);
  });
});

describe("speed", () => {
  it("measures the last moments only", () => {
    const s = new Speed();
    s.add(0, 0); s.add(10, 200); s.add(60, 250); s.add(110, 300);
    expect(s.at(300)).toBeGreaterThan(0.9);
  });
  it("is zero after a pause", () => {
    const s = new Speed();
    s.add(0, 0); s.add(100, 50);
    expect(s.at(400)).toBe(0);
  });
});

describe("swiping between photos", () => {
  it("goes by distance or by flick, in the right direction", () => {
    expect(swipeStep(-120, 390, 0)).toBe(1);
    expect(swipeStep(120, 390, 0)).toBe(-1);
    expect(swipeStep(-40, 390, -0.8)).toBe(1);
    expect(swipeStep(-40, 390, 0)).toBe(0);
    expect(swipeStep(-40, 390, 0.8)).toBe(0);
  });
});

describe("zooming", () => {
  const media = { width: 300, height: 400 }, stage = { width: 390, height: 844 };
  it("keeps the point under the fingers in place", () => {
    const z = zoomAt({ scale: 1, x: 0, y: 0 }, 2, 50, -80);
    expect(z).toEqual({ scale: 2, x: -50, y: 80 });
  });
  it("never leaves the picture out of view or smaller than the screen", () => {
    expect(clampZoom({ scale: 0.4, x: 90, y: 90 }, media, stage)).toEqual({ scale: 1, x: 0, y: 0 });
    expect(clampZoom({ scale: 2, x: 900, y: 0 }, media, stage)).toEqual({ scale: 2, x: 105, y: 0 });
    expect(clampZoom({ scale: 99, x: 0, y: 0 }, media, stage).scale).toBe(4);
  });
});
