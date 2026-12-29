"use client";

import { useActionState, useState } from "react";
import { authenticate, type AuthState } from "./actions";
import { PasswordField } from "./PasswordField";

type Mode = "signin" | "signup" | "forgot";

const SUBMIT: Record<Mode, string> = {
  signin: "Sign in",
  signup: "Create account",
  forgot: "Email me a reset link",
};

const LINK = "w-full text-center text-sm text-slate-300 underline-offset-4 hover:underline";

export function LoginForm({ next }: { next: string }) {
  const [mode, setMode] = useState<Mode>("signin");
  const [state, action, pending] = useActionState<AuthState, FormData>(authenticate, {});
  const [handled, setHandled] = useState(state);
  if (state !== handled) {
    setHandled(state);
    if (state.signedUp) setMode("signin");
  }
  // A message belongs to the screen it appeared on.
  const [staleState, setStaleState] = useState<AuthState | null>(null);
  const shown = state === staleState ? {} : state;

  function show(next: Mode) {
    setMode(next);
    setStaleState(state);
  }

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      {mode === "signup" && (
        <label className="block">
          <span className="label">Display name</span>
          <input name="display_name" required maxLength={40} autoComplete="nickname" className="field" />
        </label>
      )}
      <label className="block">
        <span className="label">Email</span>
        <input
          name="email"
          type="email"
          required
          defaultValue={state.email}
          autoComplete={mode === "signup" ? "email" : "username"}
          autoCapitalize="none"
          className="field"
        />
      </label>
      {mode !== "forgot" && (
        <PasswordField
          key={mode}
          label="Password"
          autoComplete={mode === "signup" ? "new-password" : "current-password"}
          minLength={mode === "signup" ? 8 : undefined}
        />
      )}
      {shown.error && (
        <p role="alert" className="text-sm text-red-300">
          {shown.error}
        </p>
      )}
      {shown.notice && (
        <p role="status" className="text-sm text-lime-300">
          {shown.notice}
        </p>
      )}
      <button type="submit" name="intent" value={mode} disabled={pending} className="btn-primary w-full">
        {pending ? "Working…" : SUBMIT[mode]}
      </button>
      {shown.offerResend && (
        <button
          type="submit"
          name="intent"
          value="resend"
          formNoValidate
          disabled={pending}
          className="btn-secondary w-full"
        >
          Resend confirmation email
        </button>
      )}
      {mode === "signin" && (
        <button type="button" onClick={() => show("forgot")} className={LINK}>
          Forgot password?
        </button>
      )}
      <button type="button" onClick={() => show(mode === "signin" ? "signup" : "signin")} className={LINK}>
        {mode === "signin" ? "New here? Create an account" : "Have an account? Sign in"}
      </button>
    </form>
  );
}
