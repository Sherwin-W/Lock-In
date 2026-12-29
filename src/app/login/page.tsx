import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-next";
import { LoginForm } from "@/features/auth/LoginForm";
import { LOGIN_NOTICES } from "@/features/auth/messages";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; notice?: string }>;
}) {
  const params = await searchParams;
  const next = safeNext(params.next);
  if (await getUser()) redirect(next);
  const notice = LOGIN_NOTICES[params.notice ?? ""];

  return (
    <section className="card">
      <h1 className="text-2xl font-black">Join the league</h1>
      <p className="mb-5 mt-1 text-sm text-slate-300">Sign in to track habits and climb the weekly standings.</p>
      {notice && (
        <p role="status" className={`mb-4 text-sm ${notice.tone === "good" ? "text-lime-300" : "text-red-300"}`}>
          {notice.text}
        </p>
      )}
      <LoginForm next={next} />
    </section>
  );
}
