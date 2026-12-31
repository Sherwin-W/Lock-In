"use client";

import { useLinkStatus } from "next/link";

/** Put inside a <Link>: a thin bar at the top of the screen while its page is on the way. */
export function LinkBusy() {
  const { pending } = useLinkStatus();
  return pending ? <span className="link-busy" role="status"><span className="sr-only">Loading…</span></span> : null;
}
