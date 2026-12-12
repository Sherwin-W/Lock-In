import { isLocalMode } from "@/lib/local/mode";
import { createLocalClient } from "@/lib/local/client";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  if (!isLocalMode()) return new Response(null, { status: 404 });
  const client = await createLocalClient();
  const path = new URL(request.url).searchParams.get("path") ?? "";
  const { data, error } = await client.storage.from("proofs").download(path);
  if (error || !data) return new Response(null, { status: 404 });
  return new Response(data, { headers: {
    "Content-Type": "image/jpeg", "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  } });
}
