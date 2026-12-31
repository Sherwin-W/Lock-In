"use client";

import { BusyButton } from "@/components/BusyButton";
import Link from "next/link";
import { useActionState } from "react";
import { updatePassword, type AuthState } from "./actions";
import { PasswordField } from "./PasswordField";

export function ResetPasswordForm({ email }: { email: string }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(updatePassword, {});

  if (state.notice) {
    return (
      <div className="space-y-4">
        <p role="status" className="form-success">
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
        <p role="alert" className="form-error">
          {state.error}
        </p>
      )}
      <BusyButton busy={pending} label="Saving…" type="submit" disabled={pending} className="btn-primary w-full">
        Save new password
      </BusyButton>
    </form>
  );
}
