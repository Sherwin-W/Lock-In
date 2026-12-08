import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { JoinButton } from "@/features/league/JoinButton";

export const dynamic = "force-dynamic";

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();

  // Signed out: keep the invite path through sign-in.
  if (!auth.user) {
    return (
      <section className="card text-center">
        <h1 className="text-2xl font-black">You&apos;ve been invited</h1>
        <p className="mb-5 mt-2 text-sm text-slate-300">Sign in or create an account to see this league and join.</p>
        <Link href={`/login?next=${encodeURIComponent(`/invite/${token}`)}`} className="btn-primary w-full">
          Continue
        </Link>
      </section>
    );
  }

  const { data } = await supabase.rpc("preview_invite", { p_token: token });
  const preview = (data as { league_id: string; league_name: string; already_member: boolean }[] | null)?.[0];

  if (!preview) {
    return (
      <section role="alert" className="card text-center">
        <h1 className="text-xl font-black">Invite not valid</h1>
        <p className="mb-5 mt-2 text-sm text-slate-300">
          This link is invalid or has been revoked. Ask your friend for a fresh one.
        </p>
        <Link href="/" className="btn-secondary w-full">
          Back home
        </Link>
      </section>
    );
  }

  if (preview.already_member) redirect(`/league/${preview.league_id}`);

  return (
    <section className="card text-center">
      <p className="text-sm text-slate-300">You&apos;re invited to join</p>
      <h1 className="mb-5 mt-1 text-2xl font-black">{preview.league_name}</h1>
      <JoinButton token={token} />
    </section>
  );
}
