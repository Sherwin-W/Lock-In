import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import { getUser } from "@/lib/supabase/server";
import { signOut } from "@/features/auth/actions";
import { InstallPrompt } from "@/features/pwa/InstallPrompt";
import { UpdateNotice } from "@/features/pwa/UpdateNotice";

export const metadata: Metadata = {
  title: "Habit League",
  description: "A private weekly leaderboard for friends who keep each other honest.",
  applicationName: "Lock In",
  appleWebApp: { capable: true, title: "Lock In", statusBarStyle: "black-translucent" },
  icons: {
    icon: [
      { url: "/icons/icon.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192.png", type: "image/png", sizes: "192x192" },
    ],
    apple: { url: "/icons/apple-touch-icon.png", sizes: "180x180" },
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0b1020",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getUser().catch(() => null);
  const portfolio = process.env.NEXT_PUBLIC_PORTFOLIO_URL;

  return (
    <html lang="en">
      <body>
        <header className="mx-auto flex max-w-xl items-center justify-between px-4 py-4">
          <Link href="/" className="text-lg font-black tracking-tight">
            Habit<span className="text-lime-300">League</span>
          </Link>
          <nav className="flex items-center gap-3 text-sm text-slate-300">
            {portfolio && (
              <a href={portfolio} className="underline-offset-4 hover:underline">
                Exit to Portfolio
              </a>
            )}
            {user && (
              <form action={signOut}>
                <button type="submit" className="underline-offset-4 hover:underline">
                  Sign out
                </button>
              </form>
            )}
          </nav>
        </header>
        <main className="mx-auto max-w-xl space-y-4 px-4 pb-16">
          {children}
          <InstallPrompt />
        </main>
        <UpdateNotice />
      </body>
    </html>
  );
}
