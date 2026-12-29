// Prerendered at build time, so it always names the deployment that serves it.
export const dynamic = "force-static";

export function GET() {
  return Response.json({ buildId: process.env.APP_BUILD_ID });
}
