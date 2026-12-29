// Browser-only: read the capture time, fingerprint the original file, and
// shrink it to a small JPEG. Redrawing through a canvas also strips every
// EXIF field (including GPS) before anything leaves the phone.
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { CAPTURE_TAGS, readCaptureTime } from "./exif";

export type PreparedProof = {
  blob: Blob;
  takenLocal: string | null;
  offsetMin: number | null;
  /** SHA-256 of the original file, so the same photo can't be reused. */
  hash: string;
};

/** message is an error code understood by friendlyError(). */
export class ProofError extends Error {}

const MAX_EDGE = 1600;
const QUALITY = 0.82;

export async function prepareProof(file: File): Promise<PreparedProof> {
  let tags: Record<string, unknown> | undefined;
  try {
    const { default: exifr } = await import("exifr"); // loaded only when a photo is picked
    tags = await exifr.parse(file, { pick: [...CAPTURE_TAGS], reviveValues: false });
  } catch {
    tags = undefined;
  }
  // Undated images (screenshots, saved photos) are sent without a date; the
  // server decides. While strict proof is off, any photo counts for today.
  const { takenLocal, offsetMin } = readCaptureTime(tags);

  // noble works outside secure contexts too (e.g. testing over a LAN IP).
  const hash = bytesToHex(sha256(new Uint8Array(await file.arrayBuffer())));
  const blob = await shrink(file);
  return { blob, takenLocal, offsetMin, hash };
}

async function shrink(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode(); // <img> applies EXIF orientation
    const scale = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new ProofError("unreadable_photo");
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", QUALITY));
    if (!blob) throw new ProofError("unreadable_photo");
    return blob;
  } catch (e) {
    throw e instanceof ProofError ? e : new ProofError("unreadable_photo");
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Form fields shared by check-in and appeal uploads. */
export function proofFormData(proof: PreparedProof, fields: Record<string, string>): FormData {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  form.set("taken_local", proof.takenLocal ?? "");
  form.set("taken_offset", proof.offsetMin === null ? "" : String(proof.offsetMin));
  form.set("hash", proof.hash);
  form.set("photo", proof.blob, "proof.jpg");
  return form;
}
