import type { Metadata } from "next";
import Link from "next/link";
import { AppIcon } from "@/components/brand/logo";
import { SiteHeader } from "@/components/market/site-header";
import { APP_NAME } from "@/lib/brand";
import { demoListingsEnabled } from "@/lib/demo-mode";
import { getActor } from "@/server/auth/current";

export const metadata: Metadata = { robots: { index: true, follow: true } };

export default async function MarketLayout({ children }: { children: React.ReactNode }) {
  const actor = await getActor();
  return (
    <div className="flex min-h-dvh flex-col bg-cream-100">
      {demoListingsEnabled() ? (
        <div className="border-b border-amber-500 bg-amber-300 px-4 py-1.5 text-center text-xs font-bold text-ink-900 sm:text-sm" role="note">
          Demo mode: homes marked DEMO are examples, not real properties. <Link href="/demo" className="underline">How the demo works</Link>
        </div>
      ) : null}
      <SiteHeader user={actor ? { role: actor.role, name: actor.name } : null} />
      <div className="flex-1">{children}</div>
      <footer className="border-t border-cream-300 bg-white">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 text-sm sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
          <div className="space-y-3">
            <AppIcon className="size-8" />
            <p className="text-ink-600">{APP_NAME} connects renters directly with landlords. We never hold your money, and we don&apos;t charge tenants agency fees.</p>
          </div>
          <div>
            <p className="font-bold text-ink-900">Find</p>
            <ul className="mt-2 space-y-1.5 text-ink-600">
              <li><Link className="hover:text-ink-900" href="/homes">Homes to rent</Link></li>
              <li><Link className="hover:text-ink-900" href="/student">Student housing</Link></li>
              <li><Link className="hover:text-ink-900" href="/roommates">Roommates</Link></li>
              <li><Link className="hover:text-ink-900" href="/rooms">Rooms to share</Link></li>
            </ul>
          </div>
          <div>
            <p className="font-bold text-ink-900">Tools</p>
            <ul className="mt-2 space-y-1.5 text-ink-600">
              <li><Link className="hover:text-ink-900" href="/tools/true-cost-calculator">True cost calculator</Link></li>
              <li><Link className="hover:text-ink-900" href="/tools/rent-calculator">Move-in cost calculator</Link></li>
              <li><Link className="hover:text-ink-900" href="/compare">Compare homes</Link></li>
            </ul>
          </div>
          <div>
            <p className="font-bold text-ink-900">Stay safe</p>
            <ul className="mt-2 space-y-1.5 text-ink-600">
              <li><Link className="hover:text-ink-900" href="/safety">Renting safely</Link></li>
              <li><Link className="hover:text-ink-900" href="/privacy">Privacy</Link></li>
              <li><Link className="hover:text-ink-900" href="/terms">Terms</Link></li>
            </ul>
          </div>
        </div>
      </footer>
    </div>
  );
}
