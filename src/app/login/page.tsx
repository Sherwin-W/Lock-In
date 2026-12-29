import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-next";
import { LoginForm } from "@/features/auth/LoginForm";
import { isLocalMode } from "@/lib/local/mode";
import { startLocalDemo } from "@/lib/local/demo-actions";
import { RankCrest } from "@/components/RankCrest";
import { LOGIN_NOTICES } from "@/features/auth/messages";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; notice?: string }> }) {
  const params = await searchParams;
  const next = safeNext(params.next);
  if (await getUser()) redirect(next);
  const notice = LOGIN_NOTICES[params.notice ?? ""];
  return <div className="login-layout">
    <div className="login-intro"><p className="eyebrow mb-4">Little wins. Real friends.</p><h1>A little better.<br />Together.</h1><RankCrest level={1} size={210} /><p className="muted small">Make good habits your next shared adventure.<br />A fresh week. A new crest. Your favorite people.</p></div>
    <section className="card login-form"><h2>Welcome to the league.</h2><p className="muted small mt-3 mb-7">{next.startsWith("/invite/") ? "Your friend saved you a spot. Sign in or create an account to join them." : "Your next little win starts here."}</p>
      {notice && <p role="status" className={`mb-4 ${notice.tone === "good" ? "form-success" : "form-error"}`}>{notice.text}</p>}
      <LoginForm next={next} />
      {isLocalMode() && !next.startsWith("/invite/") && <div className="demo-entry"><p className="eyebrow">Just looking around?</p><p className="muted small mt-2 mb-3">Two demo friends. A league of sample wins. No sign-up needed.</p><form action={startLocalDemo} className="flex gap-2"><button className="btn-secondary flex-1" name="persona" value="alex">Try as Alex</button><button className="btn-secondary flex-1" name="persona" value="sam">Try as Sam</button></form></div>}
    </section>
  </div>;
}
