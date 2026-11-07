import { Heart } from "lucide-react";
import Link from "next/link";
import { ListingGrid } from "@/components/market/listing-card";
import { SavedSearchList } from "@/components/market/saved-search-list";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { requirePageActor } from "@/server/auth/current";
import { listSavedSearches } from "@/server/services/discovery";
import { listSaved, recentlyViewed } from "@/server/services/listings";
import { filterOptions } from "@/server/services/market-ui";

export const metadata = { title: "Saved homes" };

export default async function SavedPage() {
  const actor = await requirePageActor("tenant");
  const opts = await filterOptions(actor);
  const [saved, searches, recent] = await Promise.all([listSaved(actor, { workplaceZoneId: opts.savedWorkplaceZoneId }), listSavedSearches(actor), recentlyViewed(actor)]);
  return (
    <>
      <PageHeader
        title="Saved homes"
        description={opts.savedWorkplaceZoneId ? "Ranked by true monthly cost to your workplace. Homes without commute data are listed last." : "Set your workplace to rank these by true monthly cost."}
        actions={<>{saved.length >= 2 ? <ButtonLink href={`/compare?ids=${saved.slice(0, 4).map((s) => s.id).join(",")}`} variant="outline">Compare top {Math.min(4, saved.length)}</ButtonLink> : null}{!opts.savedWorkplaceZoneId ? <ButtonLink href="/tenant/commute">Set workplace</ButtonLink> : null}</>}
      />
      {saved.length ? <ListingGrid items={saved} canSave /> : <EmptyState icon={<Heart className="size-6" />} title="No saved homes yet" description="Tap the heart on any home to keep it here." action={<ButtonLink href="/homes">Find a home</ButtonLink>} />}
      <section className="mt-10">
        <h2 className="mb-3 text-lg font-semibold text-ink-900">Saved searches</h2>
        {searches.length ? (
          <SavedSearchList items={searches.map((s) => ({ id: s._id.toString(), name: s.name, alerts: s.alerts, href: `/homes?${new URLSearchParams(s.query as Record<string, string>).toString()}` }))} />
        ) : (
          <p className="text-sm text-ink-600">Save a search from <Link href="/homes" className="font-semibold text-emerald-700 hover:underline">Find a home</Link> to get alerts when new homes match.</p>
        )}
      </section>
      {recent.length ? (
        <section className="mt-10">
          <h2 className="mb-3 text-lg font-semibold text-ink-900">Recently viewed</h2>
          <ListingGrid items={recent.slice(0, 6)} canSave />
        </section>
      ) : null}
    </>
  );
}
