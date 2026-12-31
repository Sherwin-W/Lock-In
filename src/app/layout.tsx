import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { LinkBusy } from "@/components/LinkBusy";
import { NavProgress } from "@/components/NavProgress";
import { PhoneViewport } from "@/features/pwa/PhoneViewport";
import "./globals.css";
import "./app.css";
import "./garden.css";
import { THEME_BOOT } from "@/features/app/theme";
import { getUser } from "@/lib/supabase/server";
import { isLocalMode } from "@/lib/local/mode";
import { startLocalDemo } from "@/lib/local/demo-actions";
import { RankCrest } from "@/components/RankCrest";
import { InstallPrompt } from "@/features/pwa/InstallPrompt";
import { UpdateNotice } from "@/features/pwa/UpdateNotice";

export const metadata: Metadata = {
  title: { default: "Habit League · Better together", template: "%s · Habit League" },
  description: "Little wins. Real friends. A fresh adventure every week.",
  applicationName: "Lock In",
  // "default" keeps content below the iOS status bar in the light themes.
  appleWebApp: { capable: true, title: "Lock In", statusBarStyle: "default" },
  icons: {
    icon: [
      { url: "/icons/icon.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192.png", type: "image/png", sizes: "192x192" },
    ],
    apple: { url: "/icons/apple-touch-icon.png", sizes: "180x180" },
  },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#f6f5f0" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getUser().catch(() => null);
  const portfolio = process.env.NEXT_PUBLIC_PORTFOLIO_URL;
  return <html lang="en" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} /></head><body>
    <a href="#main" className="skip-link">Skip to content</a>
    <header className="site-header">
      <Link href="/" className="brand" aria-label="Habit League home"><LinkBusy /><RankCrest size={32} /><span>habit<span>league</span><span className="sr-only"> Habit League</span></span></Link>
      <nav className="header-nav" aria-label="Main navigation">
        {user && <Link href="/">Your leagues<LinkBusy /></Link>}
        {portfolio && <a href={portfolio} className="optional-nav">Portfolio ↗</a>}

      </nav>
    </header>
    <main id="main" className="app-shell">
      {isLocalMode() && <p className="demo-notice"><span className="demo-dot" />Local demo · made-up accounts welcome · saved on this device</p>}
      {isLocalMode() && user?.email?.endsWith("@habit-league.demo") && <div className="demo-switch"><p>Sample league · viewing as <strong>{user.email.startsWith("alex") ? "Alex" : "Sam"}</strong></p><div className="flex items-center gap-3"><Link href="/demo/next-week" className="demo-preview-link">Preview Monday</Link><Link href="/demo/social" className="demo-preview-link">Test data</Link><form action={startLocalDemo}><button name="persona" value={user.email.startsWith("alex") ? "sam" : "alex"}>Switch to {user.email.startsWith("alex") ? "Sam" : "Alex"} ↔</button></form></div></div>}
      {children}
      <InstallPrompt />
    </main>
    <UpdateNotice />
    <PhoneViewport />
    <NavProgress />
  </body></html>;
}
