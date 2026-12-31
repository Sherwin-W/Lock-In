"use server";

import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isLocalMode, LOCAL_SESSION_COOKIE } from "./mode";

export async function startLocalDemo(form: FormData) {
  if (!isLocalMode()) throw new Error("Demo accounts are available only in local development.");
  const persona = form.get("persona");
  if (persona !== "alex" && persona !== "sam") throw new Error("Choose a demo friend.");
  const { getLocalDb } = await import("./client");
  const { prepareDemo } = await import("./demo");
  const db = await getLocalDb();
  const demo = await prepareDemo(db);
  await (await import("./garden")).prepareGardens(db, demo);
  await (await import("./social")).prepareSocial(db, demo);
  const token = randomBytes(32).toString("hex");
  await db.query("insert into auth.local_sessions(token,user_id) values ($1,$2)", [token, demo[persona]]);
  (await cookies()).set(LOCAL_SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 604800 });
  redirect(`/league/${demo.league}${form.get("garden") === "open" ? "?garden=open" : ""}`);
}
