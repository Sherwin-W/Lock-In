import { isTransient } from "@/lib/supabase/options";

const UNREACHABLE = "We couldn't reach the sign-in service. Check your connection and try again.";
const TOO_MANY = "Too many attempts. Wait a few minutes and try again.";
const UNKNOWN = "Something went wrong on our side. Please try again in a moment.";

const MESSAGES: Record<string, string> = {
  // Same text whether the address is unknown or the password is wrong.
  invalid_credentials:
    "That email and password don't match. If you signed up more than once, only the first password counts. You can reset it below.",
  // Supabase sends this only after the right password, so it reveals nothing.
  email_not_confirmed: "Your email isn't confirmed yet. Open the link we emailed you, or send a new one.",
  over_request_rate_limit: TOO_MANY,
  over_email_send_rate_limit: "We've sent too many emails just now. Wait a few minutes and try again.",
  email_address_invalid: "Enter a valid email address.",
  validation_failed: "Enter a valid email address.",
  weak_password: "That password is too easy to guess. Try a longer one.",
  same_password: "That's already your password. Choose a different one, or go back and sign in.",
  signup_disabled: "New accounts are closed right now.",
  email_address_not_authorized: "We couldn't send your confirmation email. Please tell the person who invited you.",
  user_banned: "This account can't sign in right now.",
  session_not_found: "This reset link is no longer active. Request a new one.",
  // Local test mode only (real Supabase doesn't reveal existing addresses).
  user_already_exists: "An account with that email already exists here. Sign in instead.",
  local_no_email: "Email links don't work in local test mode. Make another account instead.",
};

/** User-facing text for a Supabase Auth error. Never shows the raw message. */
export function authMessage(error: { code?: string; status?: number }): string {
  if (isTransient(error)) return UNREACHABLE;
  if (error.code && MESSAGES[error.code]) return MESSAGES[error.code];
  return error.status === 429 ? TOO_MANY : UNKNOWN;
}

/** Shown on /login after an email link; keyed by ?notice= so no text comes from the URL. */
export const LOGIN_NOTICES: Record<string, { tone: "good" | "bad"; text: string }> = {
  confirmed: { tone: "good", text: "Email confirmed. Sign in with your email and password." },
  link_expired: {
    tone: "bad",
    text: "That link has expired or was already used. If you've already confirmed your email, just sign in.",
  },
  reset_other_browser: {
    tone: "bad",
    text: "That reset link couldn't be used in this browser. Choose “Forgot password?” to get a new one here.",
  },
  unreachable: { tone: "bad", text: UNREACHABLE },
};
