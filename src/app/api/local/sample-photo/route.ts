import { isLocalMode } from "@/lib/local/mode";
import { createLocalClient } from "@/lib/local/client";
import { samplePhoto } from "@/lib/local/sample-photo";

export const dynamic = "force-dynamic";
export async function GET() {
  if (!isLocalMode()) return new Response(null, { status: 404 });
  const client = await createLocalClient();
  if (!(await client.auth.getUser()).data.user) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(await samplePhoto()), { headers: {
    "Content-Type": "image/jpeg", "Cache-Control": "private, no-store",
    "Content-Disposition": 'attachment; filename="habit-league-test.jpg"',
  } });
}
