"use client";

import { BusyButton } from "@/components/BusyButton";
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
      <BusyButton busy={pending} label="Working…" type="submit" disabled={pending} className="btn-primary w-full">
        Choose a new password
      </BusyButton>
      {state.error && (
        <Link href="/login" className="btn-secondary w-full">
          Go to sign in
        </Link>
      )}
    </form>
  );
}
