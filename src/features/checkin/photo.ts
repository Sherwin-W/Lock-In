// Appeal photos still travel as a form to a server action. Check-ins upload
// straight to storage instead (see features/media/upload.ts).
import { prepareProof as prepare, ProofError, type ReadyProof } from "@/features/media/prepare";

export { ProofError };
export const prepareProof = (file: File) => prepare(file);

/** Form fields for an appeal upload. */
export function proofFormData(proof: ReadyProof, fields: Record<string, string>): FormData {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  form.set("taken_local", proof.takenLocal ?? "");
  form.set("taken_offset", proof.offsetMin === null ? "" : String(proof.offsetMin));
  form.set("hash", proof.hash);
  form.set("photo", proof.file, "proof.jpg");
  return form;
}
