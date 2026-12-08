import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-next";
import { LoginForm } from "@/features/auth/LoginForm";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const next = safeNext((await searchParams).next);
  if (await getUser()) redirect(next);

  return (
    <section className="card">
      <h1 className="text-2xl font-black">Join the league</h1>
      <p className="mb-5 mt-1 text-sm text-slate-300">Sign in to track habits and climb the weekly standings.</p>
      <LoginForm next={next} />
    </section>
  );
}
