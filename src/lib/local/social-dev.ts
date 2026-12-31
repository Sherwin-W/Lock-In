"use server";

import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { isLocalMode } from "./mode";

/** Test data for the local demo. Refuses to run anywhere else, or for anyone but Alex and Sam. */
export async function socialDev(form: FormData) {
  if (!isLocalMode()) throw new Error("Demo controls are available only in local development.");
  const [{ getLocalDb }, { prepareDemo }, social, user] = await Promise.all([import("./client"), import("./demo"), import("./social"), getUser()]);
  const db = await getLocalDb(), demo = await prepareDemo(db);
  if (!user || (user.id !== demo.alex && user.id !== demo.sam)) throw new Error("Sign in as Alex or Sam first.");
  const op = String(form.get("op"));
  if (op === "big") redirect(`/league/${await social.bigLeague(db, demo)}?tab=league`);
  const count = Number(op);
  if (![1, 5, 120].includes(count)) throw new Error("Unknown demo control.");
  await social.sendDemoMessages(db, demo.league, user.id, count);
  redirect(`/league/${demo.league}?tab=league`);
}
