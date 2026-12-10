"use client";

import Link from "next/link";
import { RankCrest } from "@/components/RankCrest";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <section className="card invite-landing" role="alert"><RankCrest size={110} /><p className="eyebrow mb-3">A small detour</p><h1>Let&apos;s try that again.</h1><p className="muted small mb-6">We couldn&apos;t load this page. Check your connection, then give it another go.</p><div className="flex flex-wrap justify-center gap-3"><button className="btn-primary" onClick={reset}>Try again</button><Link href="/" className="btn-secondary">Back to your leagues</Link></div></section>;
}
