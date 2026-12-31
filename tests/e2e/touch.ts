import type { Page } from "@playwright/test";

type Point = [x: number, y: number];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Real touch input through Chrome, so scrolling, pointer events and gestures behave as on a phone. */
export async function touches(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel", points: Point[]) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  return {
    /** One finger from a to b in `ms`, then up (or cancelled by the system, or left down with hold). */
    async drag([x1, y1]: Point, [x2, y2]: Point, { ms = 300, steps = 12, end = "up", pause = 0 }: { ms?: number; steps?: number; end?: "up" | "cancel" | "hold"; pause?: number } = {}) {
      await send("touchStart", [[x1, y1]]);
      for (let i = 1; i <= steps; i++) {
        await wait(ms / steps);
        await send("touchMove", [[x1 + ((x2 - x1) * i) / steps, y1 + ((y2 - y1) * i) / steps]]);
      }
      if (pause) await wait(pause);
      if (end !== "hold") await send(end === "up" ? "touchEnd" : "touchCancel", []);
    },
    lift: () => send("touchEnd", []),
    async tap(p: Point) { await send("touchStart", [p]); await wait(30); await send("touchEnd", []); },
    /** Two fingers around `at`, moving from `from` to `to` px apart. */
    async pinch([x, y]: Point, from: number, to: number) {
      const at = (d: number): Point[] => [[x - d / 2, y], [x + d / 2, y]];
      await send("touchStart", at(from));
      for (let i = 1; i <= 10; i++) { await wait(20); await send("touchMove", at(from + ((to - from) * i) / 10)); }
      await send("touchEnd", []);
    },
  };
}
