import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ConfirmForm } from "@/features/auth/ConfirmForm";
import { nextFromRedirectTo } from "@/lib/safe-next";

// The address holds a one-time token: keep it out of Referer headers.
export const metadata: Metadata = { referrer: "no-referrer", robots: { index: false } };

// Where our email templates point. Unlike /auth/callback (PKCE), this works in
// any browser, so signing up in the installed app and confirming in Safari is fine.
export default async function ConfirmPage({
  searchParams,
}: {
  searchParams: Promise<{ token_hash?: string; type?: string; next?: string }>;
}) {
  const { token_hash, type, next } = await searchParams;
  if (typeof token_hash !== "string" || (type !== "email" && type !== "recovery")) {
    redirect("/login?notice=link_expired");
  }
  return (
    <section className="card text-center">
      <ConfirmForm tokenHash={token_hash} type={type} next={nextFromRedirectTo(next)} />
    </section>
  );
}
