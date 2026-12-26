import type { Metadata } from "next";
import { SiteFooter } from "@/components/market/site-footer";
import { SiteHeader } from "@/components/market/site-header";
import { getActor } from "@/server/auth/current";

export const metadata: Metadata = { robots: { index: true, follow: true } };

export default async function MarketLayout({ children }: { children: React.ReactNode }) {
  const actor = await getActor();
  return (
    <div className="flex min-h-dvh flex-col bg-cream-50">
      <SiteHeader user={actor ? { role: actor.role, name: actor.name } : null} />
      <div className="flex-1">{children}</div>
      <SiteFooter />
    </div>
  );
}
