"use client";

import Link from "next/link";
import { useActionState } from "react";
import { updatePassword, type AuthState } from "./actions";
import { PasswordField } from "./PasswordField";

export function ResetPasswordForm({ email }: { email: string }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(updatePassword, {});

  if (state.notice) {
    return (
      <div className="space-y-4">
        <p role="status" className="text-sm text-lime-300">
          {state.notice}
        </p>
        <Link href="/" className="btn-primary w-full">
          Continue
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4">
      {/* Tells password managers which saved login to update. */}
      <input type="email" value={email} autoComplete="username" readOnly hidden />
      <PasswordField label="New password" autoComplete="new-password" minLength={8} />
      {state.error && (
        <p role="alert" className="text-sm text-red-300">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className="btn-primary w-full">
        {pending ? "Saving…" : "Save new password"}
      </button>
    </form>
  );
}
