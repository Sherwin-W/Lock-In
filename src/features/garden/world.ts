import type { PillarId } from "@/features/app/stats/pillars";

/**
 * The garden's map, in world units (about one CSS pixel on a phone).
 * Art, drop zones, beds and pets all read positions from here, so moving a
 * habitat or adding one is a change in this file plus its props in Scene.tsx.
 * Points are where a pet's feet stand.
 */
export type Point = { x: number; y: number };
export const WORLD = { width: 400, height: 820 };
/** Drawn size of a pet's 120-unit artwork, and where its feet are inside that box. */
export const PET = { size: 94, foot: 0.875 };

export const HOMES: Record<PillarId, Point> = {
  mind: { x: 74, y: 322 }, rest: { x: 326, y: 322 },
  body: { x: 74, y: 482 }, heart: { x: 326, y: 482 },
  craft: { x: 74, y: 640 }, grit: { x: 326, y: 640 },
};
/** How far a pet strolls from home. Kept small so neighbours never overlap. */
export const ROAM = { x: 26, y: 9 };

export type ZoneId = "kitchen" | "pond" | "nap";
export type Zone = { id: ZoneId; label: string; center: Point; rx: number; ry: number; spots: Point[]; petScale: number };
export const ZONES: Record<ZoneId, Zone> = {
  kitchen: { id: "kitchen", label: "Eat", center: { x: 104, y: 762 }, rx: 100, ry: 60, petScale: 0.86,
    spots: [{ x: 104, y: 790 }, { x: 52, y: 790 }, { x: 156, y: 790 }, { x: 78, y: 806 }, { x: 130, y: 806 }, { x: 28, y: 806 }] },
  pond: { id: "pond", label: "Drink", center: { x: 306, y: 748 }, rx: 94, ry: 62, petScale: 0.86,
    spots: [{ x: 306, y: 728 }, { x: 258, y: 736 }, { x: 354, y: 736 }, { x: 282, y: 722 }, { x: 330, y: 722 }, { x: 236, y: 752 }] },
  nap: { id: "nap", label: "Sleep", center: { x: 200, y: 182 }, rx: 104, ry: 66, petScale: 0.66,
    spots: [{ x: 148, y: 182 }, { x: 200, y: 176 }, { x: 252, y: 182 }, { x: 148, y: 226 }, { x: 200, y: 222 }, { x: 252, y: 226 }] },
};
/** Everyone has their own cushion, so sleeping pets never overlap. */
export const BEDS: Record<PillarId, number> = { mind: 0, body: 3, rest: 1, craft: 4, heart: 2, grit: 5 };

export type Pet = { id: PillarId; at: Point };
/** What is under a dropped pet: a place, another pet, or nothing. */
export type DropTarget = { kind: "zone"; zone: ZoneId } | { kind: "pet"; pet: PillarId } | null;

export function zoneAt(p: Point): ZoneId | null {
  for (const z of Object.values(ZONES)) {
    if (((p.x - z.center.x) / z.rx) ** 2 + ((p.y - z.center.y) / z.ry) ** 2 <= 1) return z.id;
  }
  return null;
}

/**
 * Tries each point in turn (the finger, then the pet's own middle), because on
 * a phone people aim with either. Places win over pets standing in them.
 */
export function dropTarget(points: Point[], others: Pet[], reach = 36): DropTarget {
  for (const p of points) {
    const zone = zoneAt(p);
    if (zone) return { kind: "zone", zone };
  }
  let best: { pet: PillarId; d: number } | null = null;
  for (const p of points) for (const o of others) {
    const d = Math.hypot(p.x - o.at.x, p.y - (o.at.y - 26));
    if (d <= reach && (!best || d < best.d)) best = { pet: o.id, d };
  }
  return best && { kind: "pet", pet: best.pet };
}

/** Lowest free spot in a place; when all are taken, the least recently used one is shared. */
export function freeSpot(zone: ZoneId, taken: Iterable<number>): number {
  const used = new Set(taken);
  const free = ZONES[zone].spots.findIndex((_, i) => !used.has(i));
  return free === -1 ? 0 : free;
}

/** World-to-screen fit: the whole garden, never smaller than `min` (then it scrolls). */
export function fit(width: number, height: number, min = 0.72) {
  return Math.min(1.5, Math.max(min, Math.min(width / (WORLD.width - 8), height / WORLD.height)));
}
