import { redirect } from "next/navigation";
import { ResetPasswordForm } from "@/features/auth/ResetPasswordForm";
import { getUser } from "@/lib/supabase/server";

// Reached from a reset link, which signs the user in first.
export default async function ResetPasswordPage() {
  const user = await getUser();
  if (!user) redirect("/login");
  return (
    <section className="card">
      <h1 className="mb-5 text-2xl font-black">Choose a new password</h1>
      <ResetPasswordForm email={user.email ?? ""} />
    </section>
  );
}
