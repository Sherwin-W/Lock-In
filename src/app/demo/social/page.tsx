import Link from "next/link";
import { notFound } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { isLocalMode } from "@/lib/local/mode";
import { socialDev } from "@/lib/local/social-dev";

export const dynamic = "force-dynamic";
/** Local demo only: a real 404 everywhere else. */
export default async function SocialDemo() {
  if (!isLocalMode()) notFound();
  const user = await getUser();
  if (!user?.email || !["alex@habit-league.demo", "sam@habit-league.demo"].includes(user.email)) notFound();
  const button = (op: string, label: string) => <button name="op" value={op} className="btn-secondary">{label}</button>;
  return <div className="stack" style={{ maxWidth: 560, margin: "24px auto" }}>
    <Link href="/" className="back-link">← Back</Link>
    <section className="card"><h1>Test data</h1>
      <p className="small muted mt-3">Only in the local demo. Nothing here exists in the real app.</p>
      <form action={socialDev} className="mt-5 grid gap-3">
        <h2>A busy league</h2><p className="small muted">12 members and about 90 photo and video wins, to test scrolling and paging. Alex and Sam are both in it.</p>
        {button("big", "Open the big league")}
      </form>
      <form action={socialDev} className="mt-6 grid gap-3">
        <h2>Unread messages</h2><p className="small muted">Sends you messages in the sample league&apos;s chat, so you can watch the red badge.</p>
        <div className="flex flex-wrap gap-3">{button("1", "1 message")}{button("5", "5 messages")}{button("120", "120 messages")}</div>
      </form>
    </section>
  </div>;
}
