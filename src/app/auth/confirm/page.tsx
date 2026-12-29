import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ResetLinkForm } from "@/features/auth/ResetLinkForm";

// The address holds a one-time token: keep it out of Referer headers.
export const metadata: Metadata = { referrer: "no-referrer", robots: { index: false } };

// Where our password reset email points. Unlike /auth/callback (PKCE), this works
// in any browser, so asking in the installed app and opening the link in Safari is fine.
export default async function ConfirmPage({
  searchParams,
}: {
  searchParams: Promise<{ token_hash?: string; type?: string }>;
}) {
  const { token_hash, type } = await searchParams;
  if (typeof token_hash !== "string" || type !== "recovery") redirect("/login?notice=link_expired");
  return (
    <section className="card text-center">
      <ResetLinkForm tokenHash={token_hash} />
    </section>
  );
}
