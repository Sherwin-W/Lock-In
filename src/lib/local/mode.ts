/** Explicit opt-in; the local backend can never run in a production build. */
export function isLocalMode() {
  return process.env.NODE_ENV === "development" && process.env.LOCAL_DEMO === "true";
}

export const LOCAL_SESSION_COOKIE = "habit-league-local-session";
