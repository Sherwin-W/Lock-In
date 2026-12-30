"use server";

import { getUser } from "@/lib/supabase/server";
import { PILLARS, STAGE_AT, type PillarId } from "@/features/app/stats/pillars";
import { isLocalMode } from "./mode";

export type GardenDevOp =
  | { op: "stage"; pet: PillarId; stage: number }
  | { op: "grow"; pet: PillarId }
  | { op: "set"; pet: PillarId; values: Partial<Record<"food" | "water" | "energy" | "happiness", number>> }
  | { op: "sleep"; pet: PillarId }
  | { op: "pass"; hours: number }
  | { op: "intro" }
  | { op: "reset" };

/**
 * Garden testing controls. Refuses to run outside the local demo, and only ever
 * touches the signed-in demo friend (Alex or Sam) in the on-device database.
 */
export async function gardenDev(input: GardenDevOp): Promise<{ ok: boolean; error?: string }> {
  if (!isLocalMode()) throw new Error("Garden testing controls are available only in local development.");
  const [{ getLocalDb }, { prepareDemo }, garden, user] = await Promise.all([import("./client"), import("./demo"), import("./garden"), getUser()]);
  const db = await getLocalDb();
  const demo = await prepareDemo(db);
  const who = user?.id === demo.alex ? "alex" : user?.id === demo.sam ? "sam" : null;
  if (!who) return { ok: false, error: "Sign in as Alex or Sam to use these controls." };
  const id = demo[who];
  if ("pet" in input && !PILLARS.some((p) => p.id === input.pet)) return { ok: false, error: "Unknown pet." };
  switch (input.op) {
    case "stage": {
      const stage = Math.max(0, Math.min(4, Math.trunc(input.stage)));
      await garden.setPoints(db, demo.league, id, input.pet, STAGE_AT[stage]);
      // Show it straight away; "Grow" is the one that plays the animation.
      await db.query(`update garden_pets set seen_stage=$3, credited_points=$4, activity='awake', sleep_started_at=null where user_id=$1 and pet=$2`, [id, input.pet, stage, STAGE_AT[stage]]);
      break;
    }
    case "grow": {
      const { stageFor } = await import("@/features/app/stats/pillars");
      const next = stageFor(await garden.pointsOf(db, demo.league, id, input.pet)).next;
      if (next === null) return { ok: false, error: "Already in its final form." };
      await garden.setPoints(db, demo.league, id, input.pet, next);
      break;
    }
    case "set":
      for (const key of ["food", "water", "energy", "happiness"] as const) {
        const v = input.values[key];
        if (v !== undefined) await db.query(`update garden_pets set ${key}=$3 where user_id=$1 and pet=$2`, [id, input.pet, Math.max(0, Math.min(100, Number(v) || 0))]);
      }
      break;
    case "sleep":
      await db.query("update garden_pets set activity='sleeping', sleep_started_at=now(), updated_at=now(), energy=least(energy, 40) where user_id=$1 and pet=$2 and seen_stage>0", [id, input.pet]);
      break;
    case "pass":
      await db.query("update garden_pets set updated_at=updated_at - make_interval(secs=>$2), sleep_started_at=sleep_started_at - make_interval(secs=>$2) where user_id=$1", [id, Math.max(0, Math.min(24 * 60, input.hours)) * 3600]);
      break;
    case "intro": await db.query("update gardens set intro_done_at=null where user_id=$1", [id]); break;
    case "reset": await garden.resetGarden(db, demo, who); break;
  }
  return { ok: true };
}
