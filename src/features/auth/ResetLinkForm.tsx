"use client";

import Link from "next/link";
import { useActionState } from "react";
import { openResetLink, type ResetLinkState } from "./actions";

export function ResetLinkForm({ tokenHash }: { tokenHash: string }) {
  const [state, action, pending] = useActionState<ResetLinkState>(openResetLink.bind(null, tokenHash), {});

  return (
    <form action={action} className="space-y-4">
      <h1 className="text-2xl font-black">Reset your password</h1>
      {state.error && (
        <p role="alert" className="form-error">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className="btn-primary w-full">
        {pending ? "Working…" : "Choose a new password"}
      </button>
      {state.error && (
        <Link href="/login" className="btn-secondary w-full">
          Go to sign in
        </Link>
      )}
    </form>
  );
}
