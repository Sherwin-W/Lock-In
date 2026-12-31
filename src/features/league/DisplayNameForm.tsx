"use client";
import { BusyButton } from "@/components/BusyButton";
import { useActionState } from "react";
import { updateDisplayName, type FormState } from "./actions";

export function DisplayNameForm({ current }: { current: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateDisplayName, {});
  return <form action={action}>
    <div className="flex items-end gap-2"><label className="block flex-1 min-w-0"><span className="label">Display name</span><input name="display_name" defaultValue={current} required maxLength={40} className="field" /></label><BusyButton busy={pending} label="Saving…" type="submit" disabled={pending} className="btn-secondary shrink-0">Save</BusyButton></div>
    {state.error && <p role="alert" className="form-error mt-3">{state.error}</p>}
    {state.success && <p role="status" className="form-success mt-3">{state.success}</p>}
  </form>;
}
