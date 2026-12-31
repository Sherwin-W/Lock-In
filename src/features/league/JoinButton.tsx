"use client";

import { BusyButton } from "@/components/BusyButton";
import { useActionState } from "react";
import { joinLeague, type FormState } from "./actions";

export function JoinButton({ token }: { token: string }) {
  const [state, action, pending] = useActionState<FormState>(() => joinLeague(token), {});
  return (
    <form action={action} className="space-y-3">
      {state.error && (
        <p role="alert" className="form-error">
          {state.error}
        </p>
      )}
      <BusyButton busy={pending} label="Joining…" type="submit" disabled={pending} className="btn-primary w-full">
        Join league
      </BusyButton>
    </form>
  );
}
