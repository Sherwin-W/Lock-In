import { isLocalMode } from "@/lib/local/mode";
import { createLocalClient } from "@/lib/local/client";

export const dynamic = "force-dynamic";
/** Stands in for a Supabase signed upload address. Same folder, type and size rules. */
export async function PUT(request: Request) {
  if (!isLocalMode()) return new Response(null, { status: 404 });
  const type = request.headers.get("content-type") ?? "";
  const path = new URL(request.url).searchParams.get("path") ?? "";
  const body = await request.arrayBuffer();
  if (body.byteLength > 5 * 1024 * 1024) return new Response(null, { status: 413 });
  const client = await createLocalClient();
  const { error } = await client.storage.from("proofs").upload(path, new Blob([body], { type }), { contentType: type, upsert: false });
  return new Response(null, { status: error ? 400 : 200 });
}
