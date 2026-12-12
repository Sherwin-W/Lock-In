import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { JoinButton } from "@/features/league/JoinButton";
import { RankCrest } from "@/components/RankCrest";

export const dynamic = "force-dynamic";
export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const client = await createClient();
  const { data: auth } = await client.auth.getUser();
  if (!auth.user) return <section className="card invite-landing"><RankCrest level={1} size={120} /><p className="eyebrow mb-3">A friend saved you a spot</p><h1>Better, together.</h1><p className="muted small mb-6">Join your friend&apos;s private league. Share daily habits, grow your weekly crest, and cheer each other on.</p><Link href={`/login?next=${encodeURIComponent(`/invite/${token}`)}`} className="btn-primary w-full">Continue</Link><p className="muted text-xs mt-4">Sign in or create an account to see the league.</p></section>;
  const { data } = await client.rpc("preview_invite", { p_token: token });
  const preview = (data as { league_id: string; league_name: string; already_member: boolean }[] | null)?.[0];
  if (!preview) return <section role="alert" className="card invite-landing"><RankCrest size={100} /><h1>Invite not valid</h1><p className="muted small mb-6">This link has expired or been reset. Ask your friend for a fresh invite; your account is ready to go.</p><Link href="/" className="btn-secondary w-full">Back home</Link></section>;
  if (preview.already_member) redirect(`/league/${preview.league_id}`);
  return <section className="card invite-landing"><RankCrest level={1} size={120} /><p className="eyebrow mb-3">You&apos;re invited to join</p><h1 className="break-words">{preview.league_name}</h1><p className="muted small mb-6">Check in on your daily habits. Earn 20 LP per little win. A fresh adventure starts every Monday.</p><JoinButton token={token} /><p className="muted text-xs mt-4">Your league sees your name, progress and check-in photos. Each new win needs a photo taken that day.</p></section>;
}
