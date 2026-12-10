import Link from "next/link";
import { RankCrest } from "@/components/RankCrest";

export default function NotFound() {
  return <section className="card invite-landing"><RankCrest size={110} /><p className="eyebrow mb-3">A little off the path</p><h1>This page isn&apos;t here.</h1><p className="muted small mb-6">The link may be wrong, or you may need an invitation to join this league. Your own leagues are right this way.</p><Link href="/" className="btn-primary">Back to your leagues</Link></section>;
}
