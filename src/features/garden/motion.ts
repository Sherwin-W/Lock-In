import type { Point } from "./world";

/**
 * Moves pets. One animation-frame loop runs only while something is moving and
 * writes transforms straight to the elements, so React never renders a frame.
 * Every move can be interrupted; its promise then resolves false.
 */
type Mode = "still" | "drag" | "walk" | "spring";
type Body = Point & {
  el: HTMLElement; lift: HTMLElement; scale: number; mode: Mode; vx: number; vy: number;
  tilt: number; raise: number;
  /** drag: where the feet should be; walk/spring: destination. */
  tx: number; ty: number; ts: number;
  /** drag: leftover distance between where it was grabbed and the finger. */
  ox: number; oy: number;
  fx: number; fy: number; fs: number; t: number; dur: number;
  done?: (arrived: boolean) => void;
};
const LIFT = 16;
const inOut = (t: number) => t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;

export class Motion<Id extends string> {
  private bodies = new Map<Id, Body>();
  private frame = 0;
  private last = 0;
  constructor(public reduced: boolean) {}

  add(id: Id, el: HTMLElement, lift: HTMLElement, at: Point, scale: number) {
    const old = this.bodies.get(id);
    const b: Body = old ? Object.assign(old, { el, lift })
      : { ...at, el, lift, scale, mode: "still", vx: 0, vy: 0, tilt: 0, raise: 0, tx: at.x, ty: at.y, ts: scale, ox: 0, oy: 0, fx: 0, fy: 0, fs: 1, t: 0, dur: 1 };
    this.bodies.set(id, b);
    this.draw(b);
  }
  at(id: Id): Point { const b = this.bodies.get(id); return b ? { x: b.x, y: b.y } : { x: 0, y: 0 }; }
  still(id: Id) { return this.bodies.get(id)?.mode === "still"; }

  place(id: Id, to: Point, scale: number) {
    const b = this.bodies.get(id); if (!b) return;
    this.end(b, false);
    Object.assign(b, to, { scale, tilt: 0, raise: 0, vx: 0, vy: 0 });
    this.draw(b);
  }
  grab(id: Id, finger: Point) {
    const b = this.bodies.get(id); if (!b) return;
    this.end(b, false);
    b.mode = "drag"; b.ts = 1;
    b.ox = b.x - finger.x; b.oy = b.y - finger.y;
    b.tx = finger.x; b.ty = finger.y;
    this.run();
  }
  drag(id: Id, finger: Point) { const b = this.bodies.get(id); if (b?.mode === "drag") { b.tx = finger.x; b.ty = finger.y; } }

  /** Hop along the ground. */
  walk(id: Id, to: Point, scale = 1): Promise<boolean> {
    const b = this.bodies.get(id); if (!b) return Promise.resolve(false);
    this.end(b, false);
    if (this.reduced) { this.place(id, to, scale); return Promise.resolve(true); }
    const far = Math.hypot(to.x - b.x, to.y - b.y);
    Object.assign(b, { mode: "walk", fx: b.x, fy: b.y, fs: b.scale, tx: to.x, ty: to.y, ts: scale, t: 0, dur: Math.min(1.5, 0.35 + far * 0.0034) });
    return new Promise((done) => { b.done = done; this.run(); });
  }
  /** Settle from the hand, keeping the speed it was moving at. */
  drop(id: Id, to: Point, scale = 1): Promise<boolean> {
    const b = this.bodies.get(id); if (!b) return Promise.resolve(false);
    this.end(b, false);
    if (this.reduced) { this.place(id, to, scale); return Promise.resolve(true); }
    if (Math.hypot(to.x - b.x, to.y - b.y) > 190) return this.walk(id, to, scale);
    Object.assign(b, { mode: "spring", tx: to.x, ty: to.y, ts: scale, t: 0 });
    return new Promise((done) => { b.done = done; this.run(); });
  }
  stop() { cancelAnimationFrame(this.frame); this.frame = 0; for (const b of this.bodies.values()) this.end(b, false); }

  private end(b: Body, arrived: boolean) { b.mode = "still"; const done = b.done; b.done = undefined; done?.(arrived); }
  private run() { if (!this.frame) { this.last = performance.now(); this.frame = requestAnimationFrame(this.tick); } }
  private tick = (now: number) => {
    const dt = Math.min(0.032, Math.max(0.001, (now - this.last) / 1000)); this.last = now;
    let busy = false;
    for (const b of this.bodies.values()) {
      if (b.mode === "still" && Math.abs(b.tilt) < 0.1 && b.raise < 0.1) { if (b.tilt || b.raise) { b.tilt = b.raise = 0; this.draw(b); } continue; }
      busy = true;
      this.step(b, dt);
      this.draw(b);
    }
    this.frame = busy ? requestAnimationFrame(this.tick) : 0;
  };
  /** One frame of one body. Public so tests can drive time themselves. */
  step(b: Body, dt: number) {
    const k = 1 - Math.exp(-dt * 16);
    let lean = 0, raise = 0;
    if (b.mode === "drag") {
      // The finger is tracked exactly; only the first grab offset eases away.
      b.ox -= b.ox * k; b.oy -= b.oy * k;
      const x = b.tx + b.ox, y = b.ty + b.oy;
      b.vx += ((x - b.x) / dt - b.vx) * 0.35; b.vy += ((y - b.y) / dt - b.vy) * 0.35;
      b.x = x; b.y = y; b.scale += (b.ts - b.scale) * k;
      lean = this.reduced ? 0 : Math.max(-16, Math.min(16, b.vx * 0.035)); raise = LIFT;
    } else if (b.mode === "walk") {
      b.t = Math.min(1, b.t + dt / b.dur);
      const e = inOut(b.t), hops = Math.max(2, Math.round(b.dur * 3.2));
      b.x = b.fx + (b.tx - b.fx) * e; b.y = b.fy + (b.ty - b.fy) * e; b.scale = b.fs + (b.ts - b.fs) * e;
      raise = Math.abs(Math.sin(b.t * hops * Math.PI)) * 9;
      lean = Math.sign(b.tx - b.fx) * 4 * Math.sin(b.t * Math.PI);
      if (b.t >= 1) this.end(b, true);
    } else if (b.mode === "spring") {
      b.t += dt;
      for (let i = 0; i < 2; i++) {
        const h = dt / 2;
        b.vx += ((b.tx - b.x) * 190 - b.vx * 22) * h; b.vy += ((b.ty - b.y) * 190 - b.vy * 22) * h;
        b.x += b.vx * h; b.y += b.vy * h;
      }
      b.scale += (b.ts - b.scale) * k;
      if (b.t > 1.2 || (Math.hypot(b.tx - b.x, b.ty - b.y) < 0.5 && Math.hypot(b.vx, b.vy) < 8)) {
        Object.assign(b, { x: b.tx, y: b.ty, scale: b.ts, vx: 0, vy: 0 }); this.end(b, true);
      }
    }
    b.tilt += (lean - b.tilt) * (1 - Math.exp(-dt * 11));
    b.raise = b.mode === "walk" ? raise : b.raise + (raise - b.raise) * k;
  }
  private draw(b: Body) {
    b.el.style.transform = `translate(${b.x.toFixed(1)}px, ${b.y.toFixed(1)}px) scale(${b.scale.toFixed(3)})`;
    b.el.style.zIndex = String(b.mode === "drag" ? 2000 : Math.round(b.y));
    b.lift.style.transform = b.raise || b.tilt ? `translateY(${(-b.raise).toFixed(1)}px) rotate(${b.tilt.toFixed(1)}deg)` : "";
  }
}
