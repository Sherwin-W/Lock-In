import { isLocalMode } from "@/lib/local/mode";
import { createLocalClient } from "@/lib/local/client";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  if (!isLocalMode()) return new Response(null, { status: 404 });
  const client = await createLocalClient();
  const path = new URL(request.url).searchParams.get("path") ?? "";
  const { data, error } = await client.storage.from("proofs").download(path);
  if (error || !data) return new Response(null, { status: 404 });
  const headers: Record<string, string> = {
    "Content-Type": path.endsWith(".mp4") ? "video/mp4" : "image/jpeg", // As Supabase does for these files: this browser may keep it, a different session may not reuse it.
    "Cache-Control": "private, max-age=3600", Vary: "Cookie",
    "X-Content-Type-Options": "nosniff", "Accept-Ranges": "bytes",
  };
  // Players ask for pieces (iPhones insist on it), as Supabase Storage answers them.
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, data.size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), data.size - 1) : data.size - 1;
    if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${data.size}` } });
    return new Response(data.slice(start, end + 1), { status: 206, headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${data.size}` } });
  }
  return new Response(data, { headers });
}
