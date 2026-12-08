import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { CreateLeagueForm } from "@/features/league/CreateLeagueForm";
import { DisplayNameForm } from "@/features/league/DisplayNameForm";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const supabase = await createClient();
  const [{ data: leagues }, { data: profile }] = await Promise.all([
    supabase.from("leagues").select("id, name, time_zone").order("created_at", { ascending: false }),
    supabase.from("profiles").select("display_name").maybeSingle(),
  ]);

  return (
    <>
      <section aria-labelledby="leagues-heading" className="card">
        <h2 id="leagues-heading" className="text-lg font-bold">
          Your leagues
        </h2>
        {leagues && leagues.length > 0 ? (
          <ul className="mt-3 space-y-2">
            {leagues.map((l) => (
              <li key={l.id}>
                <Link
                  href={`/league/${l.id}`}
                  className="flex min-h-14 items-center justify-between rounded-xl bg-white/5 px-4 py-3 hover:bg-white/10"
                >
                  <span className="font-semibold">{l.name}</span>
                  <span className="text-xs text-slate-400">{l.time_zone}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-slate-300">
            You&apos;re not in a league yet. Create one below, or open an invite link from a friend.
          </p>
        )}
      </section>

      <section aria-labelledby="create-heading" className="card">
        <h2 id="create-heading" className="mb-4 text-lg font-bold">
          Start a league
        </h2>
        <CreateLeagueForm />
      </section>

      <section className="card">
        <DisplayNameForm current={profile?.display_name ?? ""} />
      </section>
    </>
  );
}
