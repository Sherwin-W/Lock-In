"use client";

import { useActionState } from "react";
import { joinLeague, type FormState } from "./actions";

export function JoinButton({ token }: { token: string }) {
  const [state, action, pending] = useActionState<FormState>(() => joinLeague(token), {});
  return (
    <form action={action} className="space-y-3">
      {state.error && (
        <p role="alert" className="text-sm text-red-300">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className="btn-primary w-full">
        {pending ? "Joining…" : "Join league"}
      </button>
    </form>
  );
}
