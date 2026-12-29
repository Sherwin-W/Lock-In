"use client";

import Link from "next/link";
import { useActionState } from "react";
import { confirmEmailLink, type ConfirmState } from "./actions";

export function ConfirmForm({
  tokenHash,
  type,
  next,
}: {
  tokenHash: string;
  type: "email" | "recovery";
  next: string;
}) {
  const [state, action, pending] = useActionState<ConfirmState>(confirmEmailLink.bind(null, tokenHash, type), {});

  if (state.done) {
    return (
      <>
        <h1 className="text-2xl font-black">Email confirmed</h1>
        <p role="status" className="mb-5 mt-2 text-sm text-slate-300">
          You&apos;re signed in here. If you signed up in the installed app, open it and sign in with the same email and
          password.
        </p>
        <Link href={next} className="btn-primary w-full">
          Continue
        </Link>
      </>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <h1 className="text-2xl font-black">{type === "recovery" ? "Reset your password" : "Confirm your email"}</h1>
      {state.error && (
        <p role="alert" className="text-sm text-red-300">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className="btn-primary w-full">
        {pending ? "Working…" : type === "recovery" ? "Choose a new password" : "Confirm email"}
      </button>
      {state.error && (
        <Link href="/login" className="btn-secondary w-full">
          Go to sign in
        </Link>
      )}
    </form>
  );
}
