"use client";

import { useEffect } from "react";
import { useLinkStatus } from "next/link";
import { beginNavigation } from "./nav-progress";

/** Put inside a <Link>: runs the bar at the top of the screen while its page is on the way. Draws nothing itself. */
export function LinkBusy() {
  const { pending } = useLinkStatus();
  useNavigationBusy(pending);
  return null;
}

/** The same for page changes made in code. Leaving the screen also ends it. */
export function useNavigationBusy(pending: boolean) {
  useEffect(() => { if (pending) return beginNavigation(); }, [pending]);
}
