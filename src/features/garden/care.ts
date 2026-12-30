import { PILLAR_BY_ID, type PillarId } from "@/features/app/stats/pillars";
import type { Mood } from "@/features/app/stats/PillarCreature";
import type { Balance, CareAction, Garden, Need, PetCare } from "./types";

/**
 * What the meters show between server answers. Display only: the server works
 * everything out again from its own clock whenever something is saved.
 */
export function project(p: PetCare, b: Balance, elapsedMs: number): PetCare {
  const h = Math.max(0, elapsedMs) / 3600_000;
  if (p.activity === "sleeping") return { ...p, energy: Math.min(100, p.energy + h * b.sleep_per_hour) };
  const ease = (v: number, rate: number) => Math.min(v, Math.max(b.need_floor, v - h * rate));
  return { ...p, food: ease(p.food, b.food_per_hour), water: ease(p.water, b.water_per_hour), energy: Math.max(0, p.energy - h * b.energy_per_hour) };
}

/** The one thing a pet would like most, or null when it is comfortable. */
export function wants(p: PetCare, b: Balance): Need | null {
  if (p.activity === "sleeping") return null;
  const lowest = (["water", "food", "energy"] as const).reduce((a, n) => p[n] < p[a] ? n : a);
  return p[lowest] < b.healthy_at ? lowest : null;
}

/** Would the pet say no? Same rule as care_for_pet(). */
export function declines(p: PetCare, action: CareAction, b: Balance): boolean {
  if (action === "feed") return p.food >= b.full_at;
  if (action === "drink") return p.water >= b.full_at;
  if (action === "sleep") return p.activity !== "sleeping" && p.energy >= b.full_at;
  return p.activity !== "sleeping";
}

export type Spirits = "high" | "medium" | "low";
export const spirits = (happiness: number): Spirits => happiness >= 75 ? "high" : happiness >= 45 ? "medium" : "low";
export const restingMood = (p: PetCare): Mood => p.activity === "sleeping" ? "asleep" : spirits(p.happiness) === "low" || p.energy < 25 ? "sleepy" : "calm";

export const petName = (pet: PillarId, stage: number) => PILLAR_BY_ID[pet].stages[stage];
export const NEED_WORD: Record<Need, string> = { food: "hungry", water: "thirsty", energy: "sleepy" };

/** One line for the preview: the most useful thing to know right now. */
export function gardenMood(garden: Garden | null, stages: Record<PillarId, number>): { text: string; happiness: number | null } {
  const pets = garden?.pets.filter((p) => stages[p.pet] > 0) ?? [];
  if (!garden || !pets.length) return { text: Object.values(stages).some((s) => s > 0) ? "Come and say hello" : "Six eggs are waiting to hatch", happiness: null };
  const happiness = Math.round(pets.reduce((sum, p) => sum + p.happiness, 0) / pets.length);
  if (pets.every((p) => p.dormant)) return { text: "Everyone's curled up, waiting for you", happiness };
  const needy = pets.map((p) => ({ p, need: wants(p, garden.balance) })).filter((x) => x.need);
  if (needy.length === 1) return { text: `${petName(needy[0].p.pet, stages[needy[0].p.pet])} is ${NEED_WORD[needy[0].need!]}`, happiness };
  if (needy.length) return { text: `${needy.length} pets would love a visit`, happiness };
  return { text: happiness >= 75 ? "Everyone's happy" : "All calm in the garden", happiness };
}
