import type { MyStats } from "@/features/app/types";
import type { PillarId } from "@/features/app/stats/pillars";

export type Need = "food" | "water" | "energy";
export type CareAction = "feed" | "drink" | "sleep" | "wake";

/** One pet's care, true at Garden.now. Its form comes from the hexagon, never from here. */
export type PetCare = {
  pet: PillarId;
  food: number; water: number; energy: number; happiness: number;
  activity: "awake" | "sleeping";
  /** Found curled up after a long break. */
  dormant: boolean;
  wakes_at: string | null;
  /** The form its owner last saw, when it has grown since. */
  evolved_from: number | null;
};

/** garden_balance() in the garden migration: every tunable number, sent by the server. */
export type Balance = Record<
  "food_per_hour" | "water_per_hour" | "energy_per_hour" | "sleep_per_hour" | "full_at" | "healthy_at" | "low_at" | "need_floor", number>;

export type Garden = { now: string; balance: Balance; intro_done: boolean; pets: PetCare[]; stats?: MyStats };
export type CareResult = { result: "done" | "refused"; reason: "full" | "rested" | null; now: string; pet: PetCare };
