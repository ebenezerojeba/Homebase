import { Bus, CalendarCheck, Heart, Search, Users } from "lucide-react";
import Link from "next/link";
import { ListingGrid } from "@/components/market/listing-card";
import { StatusBadge } from "@/components/ui/badge";
import { ButtonLink, buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader, PageHeader, Stat } from "@/components/ui/card";
import type { Actor } from "@/server/auth/actor";
import { connectDb } from "@/server/db";
import { RoommateConnection, UserCommuteProfile, CommuteZone } from "@/server/models";
import { listSavedSearches } from "@/server/services/discovery";
import { listSaved, recentlyViewed } from "@/server/services/listings";
import { myApplications, myViewings } from "@/server/services/viewings";

/** Home for renters who don't have a tenancy on Homebase yet: their search in one place. */
export async function SeekerHome({ actor }: { actor: Actor }) {
  await connectDb();
  const profile = await UserCommuteProfile.findOne({ userId: actor.userId }).select("workplaceZoneId workplaceLabel").lean();
  const zone = profile?.workplaceZoneId ? await CommuteZone.findById(profile.workplaceZoneId).select("name").lean() : null;
  const [saved, recent, viewings, applications, searches, requests] = await Promise.all([
    listSaved(actor, { workplaceZoneId: profile?.workplaceZoneId?.toString() ?? null }),
    recentlyViewed(actor),
    myViewings(actor),
    myApplications(actor),
    listSavedSearches(actor),
    RoommateConnection.countDocuments({ toUserId: actor.userId, kind: "request", status: "pending" }),
  ]);
  const now = new Date();
  const upcoming = viewings.filter((v) => ["requested", "confirmed"].includes(v.status) && new Date(v.startsAt) >= now).slice(-3).reverse();
  return (
    <>
      <PageHeader
        title={`Welcome, ${actor.name.split(" ")[0]}`}
        description="Your home search in one place."
        actions={<ButtonLink href="/homes"><Search className="size-4" aria-hidden /> Find a home</ButtonLink>}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Saved homes" value={saved.length} icon={<Heart className="size-4" />} />
        <Stat label="Upcoming inspections" value={upcoming.length} icon={<CalendarCheck className="size-4" />} />
        <Stat label="Open applications" value={applications.filter((a) => ["submitted", "reviewing"].includes(a.status)).length} />
        <Stat label="Roommate requests" value={requests} icon={<Users className="size-4" />} />
      </div>

      <Card className="mb-6">
        <CardBody className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-emerald-50 text-emerald-700"><Bus className="size-5" aria-hidden /></span>
            <div>
              <p className="font-semibold text-ink-900">{zone ? `True cost to ${profile?.workplaceLabel ?? zone.name}` : "See what homes really cost each month"}</p>
              <p className="text-sm text-ink-600">{zone ? "Your saved homes are ranked by rent + utilities + commute." : "Set your workplace to add commute costs to every home."}</p>
            </div>
          </div>
          <Link href="/tenant/commute" className={buttonClass("outline")}>{zone ? "Change" : "Set workplace"}</Link>
        </CardBody>
      </Card>

      {upcoming.length ? (
        <Card className="mb-6">
          <CardHeader title="Upcoming inspections" action={<Link href="/tenant/viewings" className="text-sm font-semibold text-emerald-700 hover:underline">All</Link>} />
          <CardBody>
            <ul className="divide-y divide-cream-200">
              {upcoming.map((v) => (
                <li key={v._id.toString()} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span><strong className="text-ink-900">{new Date(v.startsAt).toLocaleString("en-NG", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" })}</strong> · {v.listingId?.title}</span>
                  <StatusBadge status={v.status} />
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      ) : null}

      <section className="mb-8">
        <div className="mb-3 flex items-end justify-between">
          <h2 className="text-lg font-semibold text-ink-900">Saved homes{zone ? " — cheapest true cost first" : ""}</h2>
          <Link href="/tenant/saved" className="text-sm font-semibold text-emerald-700 hover:underline">All saved</Link>
        </div>
        {saved.length ? <ListingGrid items={saved.slice(0, 6)} canSave /> : <p className="text-sm text-ink-600">Tap the heart on homes you like and they&apos;ll appear here.</p>}
      </section>

      {searches.length ? (
        <section className="mb-8">
          <h2 className="mb-3 text-lg font-semibold text-ink-900">Saved searches</h2>
          <div className="flex flex-wrap gap-2">
            {searches.map((s) => <Link key={s._id.toString()} href={`/homes?${new URLSearchParams(s.query as Record<string, string>).toString()}`} className="rounded-full border border-cream-300 bg-white px-3 py-1.5 text-sm font-semibold text-ink-800 hover:border-emerald-600">{s.name}</Link>)}
          </div>
        </section>
      ) : null}

      {recent.length ? (
        <section className="mb-8">
          <h2 className="mb-3 text-lg font-semibold text-ink-900">Recently viewed</h2>
          <ListingGrid items={recent.slice(0, 3)} canSave />
        </section>
      ) : null}

      <p className="text-sm text-ink-500">Already renting from a landlord who uses Homebase? Open the invitation link they sent you to connect your tenancy.</p>
    </>
  );
}
