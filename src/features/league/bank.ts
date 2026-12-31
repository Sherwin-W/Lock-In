"use server";

import { createClient } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/result";

export type BankCategory = "body" | "mind" | "rest" | "craft" | "heart" | "together";
export type BankTask = { label: string; category: BankCategory; pillar: Exclude<BankCategory, "together"> };

/** Contract: task_bank() -> BankTask[] in display order. */
export async function getTaskBank(): Promise<ActionResult<BankTask[]>> {
  const client = await createClient();
  const { data, error } = await client.rpc("task_bank", {});
  if (error) return { ok: false, error: friendlyError(error.message) };
  return { ok: true, data: (data ?? []) as BankTask[] };
}
