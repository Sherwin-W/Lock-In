import { isTransient } from "@/lib/supabase/options";

const UNREACHABLE = "We couldn't reach the sign-in service. Check your connection and try again.";
const TOO_MANY = "Too many attempts. Wait a few minutes and try again.";
const UNKNOWN = "Something went wrong on our side. Please try again in a moment.";

const MESSAGES: Record<string, string> = {
  // Same text whether the address is unknown or the password is wrong.
  invalid_credentials: "That email and password don't match. Try again, or reset your password below.",
  // An account from when confirmation was required. Sent only after the right
  // password, so it reveals nothing. A reset link proves the address and activates it.
  email_not_confirmed: "This account was never activated. Choose “Forgot password?” to activate it with a new password.",
  over_request_rate_limit: TOO_MANY,
  over_email_send_rate_limit: "We've sent too many emails just now. Wait a few minutes and try again.",
  email_address_invalid: "Enter a valid email address.",
  validation_failed: "Enter a valid email address.",
  weak_password: "That password is too easy to guess. Try a longer one.",
  same_password: "That's already your password. Choose a different one, or go back and sign in.",
  signup_disabled: "New accounts are closed right now.",
  user_banned: "This account can't sign in right now.",
  session_not_found: "This reset link is no longer active. Request a new one.",
  user_already_exists: "That email already has an account. Sign in, or reset your password below.",
  // Local test mode only.
  local_no_email: "Email links don't work in local test mode. Make another account instead.",
};

/** User-facing text for a Supabase Auth error. Never shows the raw message. */
export function authMessage(error: { code?: string; status?: number }): string {
  if (isTransient(error)) return UNREACHABLE;
  if (error.code && MESSAGES[error.code]) return MESSAGES[error.code];
  return error.status === 429 ? TOO_MANY : UNKNOWN;
}

/** Shown on /login after an email link; keyed by ?notice= so no text comes from the URL. */
export const LOGIN_NOTICES: Record<string, string> = {
  link_expired: "That link has expired or was already used. If you still need to reset your password, choose “Forgot password?”.",
  reset_other_browser: "That reset link couldn't be used in this browser. Choose “Forgot password?” to get a new one here.",
  unreachable: UNREACHABLE,
};
