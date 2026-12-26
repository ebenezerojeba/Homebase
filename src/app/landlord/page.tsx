import { AlertCircle, Building2, ClipboardCheck, Wallet, Wrench } from "lucide-react";
import Link from "next/link";
import mongoose from "mongoose";
import { CollectionTrend } from "@/components/charts/collection-trend";
import { StatusBadge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader, PageHeader, Stat } from "@/components/ui/card";
import { FigureStrip } from "@/components/ui/figures";
import { EmptyState } from "@/components/ui/feedback";
import { Money } from "@/components/ui/misc";
import { formatDate } from "@/lib/dates";
import { formatKobo } from "@/lib/money";
import { requirePageActor } from "@/server/auth/current";
import { landlordDashboard } from "@/server/services/reports";
import { connectDb } from "@/server/db";
import { LandlordApproval, Listing, ListingApplication, ViewingBooking } from "@/server/models";
import type { Actor } from "@/server/auth/actor";

/** Marketplace numbers for the overview (live listings, interest, pending actions). */
async function marketStats(actor: Actor) {
  await connectDb();
  const [agg, inspections, applications, approvals] = await Promise.all([
    Listing.aggregate<{ _id: null; live: number; views: number; saves: number; enquiries: number; total: number }>([
      { $match: { landlordId: new mongoose.Types.ObjectId(actor.userId), status: { $ne: "removed" } } },
      { $group: { _id: null, total: { $sum: 1 }, live: { $sum: { $cond: [{ $eq: ["$status", "published"] }, 1, 0] } }, views: { $sum: "$stats.views" }, saves: { $sum: "$stats.saves" }, enquiries: { $sum: "$stats.enquiries" } } },
    ]),
    ViewingBooking.countDocuments({ landlordId: actor.userId, status: { $in: ["requested", "confirmed"] }, startsAt: { $gte: new Date() } }),
    ListingApplication.countDocuments({ landlordId: actor.userId, status: { $in: ["submitted", "reviewing"] } }),
    LandlordApproval.countDocuments({ landlordId: actor.userId, status: "pending", expiresAt: { $gt: new Date() } }),
  ]);
  return { ...(agg[0] ?? { total: 0, live: 0, views: 0, saves: 0, enquiries: 0 }), inspections, applications, approvals };
}

function MarketStrip({ m }: { m: Awaited<ReturnType<typeof marketStats>> }) {
  return (
    <section className="mb-8" aria-labelledby="listings">
      <div className="mb-3 flex items-baseline justify-between gap-4"><h2 id="listings" className="text-xl font-bold text-ink-900">Your listings</h2><Link href="/landlord/listings" className="text-sm font-semibold text-emerald-700 underline underline-offset-4">Manage</Link></div>
      <FigureStrip
        items={[
          { label: "Live", value: m.live, href: "/landlord/listings" },
          { label: "Views", value: m.views },
          { label: "Saves", value: m.saves },
          { label: "Enquiries", value: m.enquiries, href: "/landlord/messages" },
          { label: "Upcoming inspections", value: m.inspections, href: "/landlord/viewings" },
          { label: "Open applications", value: m.applications, href: "/landlord/applications" },
        ]}
      />
    </section>
  );
}

/** Yellow, because a home is about to be free and the tenant can't go ahead without an answer. */
function ApprovalPrompt({ n }: { n: number }) {
  if (!n) return null;
  return (
    <Link href="/landlord/exit-connect" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-danfo-100 px-5 py-4 text-ink-900 hover:bg-danfo-500/40">
      <span><strong>{n === 1 ? "A tenant is moving out and needs your answer" : `${n} tenants are moving out and need your answer`}</strong><span className="block text-sm">They can&apos;t arrange visits until you approve the listing.</span></span>
      <span className="font-bold underline underline-offset-4">Review</span>
    </Link>
  );
}

export const metadata = { title: "Overview" };

export default async function LandlordOverview() {
  const actor = await requirePageActor("landlord");
  const [d, market] = await Promise.all([landlordDashboard(actor, {}), marketStats(actor)]);
  const first = actor.name.split(" ")[0];

  if (d.propertyCount === 0) {
    return (
      <>
        <PageHeader title={`Welcome, ${first}`} description="List a vacant home to find a tenant, or set up a property you already let." actions={<ButtonLink href="/landlord/listings/new" variant="outline">List a vacant home</ButtonLink>} />
        <ApprovalPrompt n={market.approvals} />
        {market.total ? <MarketStrip m={market} /> : null}
        <EmptyState
          icon={<Building2 className="size-6" />}
          title="Add your first property"
          description="Add a property and its units, then record a tenancy and invite your tenant. Works just as well for a single flat."
          action={<ButtonLink href="/landlord/properties/new">Add a property</ButtonLink>}
        />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={`Good day, ${first}`}
        description={`Year to date, ${formatDate(d.period.from)} – ${formatDate(d.period.to)}`}
        actions={
          <>
            <ButtonLink href="/landlord/payments?record=1" variant="outline">Record a payment</ButtonLink>
            <ButtonLink href="/landlord/tenancies/new">New tenancy</ButtonLink>
          </>
        }
      />

      <ApprovalPrompt n={market.approvals} />
      {d.pendingClaims.count > 0 ? (
        <Link href="/landlord/reconciliation" className="mb-6 flex items-center gap-3 rounded-2xl border border-amber-700/20 bg-amber-50 px-4 py-3 text-sm text-amber-700 transition-colors hover:bg-amber-100">
          <ClipboardCheck className="size-5 shrink-0" aria-hidden />
          <span className="flex-1">
            <strong className="font-semibold">{d.pendingClaims.count} payment{d.pendingClaims.count === 1 ? "" : "s"} awaiting your review</strong> ({formatKobo(d.pendingClaims.totalKobo)}). Check your bank records, then confirm or reject.
          </span>
          <span className="font-semibold">Review</span>
        </Link>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Confirmed rent collected" value={formatKobo(d.collectedKobo)} hint={`${d.collectedCount} confirmed payment${d.collectedCount === 1 ? "" : "s"} this year`} tone="positive" icon={<Wallet className="size-4" />} />
        <Stat label="Rent expected (billed)" value={formatKobo(d.expectedKobo)} hint="Charges due this year" />
        <Stat label="Outstanding now" value={formatKobo(d.outstandingKobo)} hint={d.overdueKobo ? `${formatKobo(d.overdueKobo)} past grace period` : "Nothing past grace period"} tone={d.overdueKobo ? "danger" : d.outstandingKobo ? "warning" : "default"} icon={<AlertCircle className="size-4" />} />
        <Stat label="Units" value={`${d.units.occupied} / ${d.units.total}`} hint={`${d.units.vacant} vacant${d.units.unavailable ? `, ${d.units.unavailable} unavailable` : ""}`} icon={<Building2 className="size-4" />} />
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <Stat label="Expenses recorded" value={formatKobo(d.expensesKobo)} hint="Year to date" />
        <Stat label="Deposits held" value={formatKobo(d.depositsHeldKobo)} hint="Not counted as rent income" />
        <Stat label="Open repairs" value={d.openMaintenance} hint={<Link href="/landlord/maintenance?open=true" className="text-emerald-700 hover:underline">View requests</Link>} icon={<Wrench className="size-4" />} />
      </div>

      {market.total ? <div className="mt-8"><MarketStrip m={market} /></div> : null}

      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader title="Rent collected" description="Confirmed payments by month (excludes deposits and pending claims)" />
          <CardBody>
            <CollectionTrend months={d.months} />
          </CardBody>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader title="Due in the next 30 days" action={<Link href="/landlord/payments" className="text-sm font-medium text-emerald-700 hover:underline">All</Link>} />
          <CardBody className="p-0">
            {d.upcoming.length ? (
              <ul className="divide-y divide-cream-200">
                {d.upcoming.map((c) => (
                  <li key={c._id.toString()} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                    <div className="min-w-0">
                      <Link href={`/landlord/tenancies/${c.tenancyId?._id}`} className="block truncate font-medium text-ink-900 hover:underline">{c.tenancyId?.tenantName}</Link>
                      <p className="text-xs text-ink-500">{c.label} · due {formatDate(c.dueDate)}</p>
                    </div>
                    <Money kobo={c.amountKobo - c.allocatedKobo} className="font-semibold" />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 py-8 text-center text-sm text-ink-500">Nothing due in the next 30 days.</p>
            )}
          </CardBody>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Recent payment activity" action={<Link href="/landlord/payments" className="text-sm font-medium text-emerald-700 hover:underline">All payments</Link>} />
          <CardBody className="p-0">
            {d.recent.length ? (
              <ul className="divide-y divide-cream-200">
                {d.recent.map((p) => (
                  <li key={p._id.toString()} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-ink-900">{p.tenancyId?.tenantName}</p>
                      <p className="text-xs text-ink-500">{formatDate(p.paidOn)} · {p.method.replace("_", " ")}{p.purpose === "deposit" ? " · deposit" : ""}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Money kobo={p.amountKobo} className="font-semibold" />
                      <StatusBadge status={p.status} />
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 py-8 text-center text-sm text-ink-500">No payments yet.</p>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Tenancies ending soon" description="Next 90 days, not yet renewed" />
          <CardBody className="p-0">
            {d.renewals.length ? (
              <ul className="divide-y divide-cream-200">
                {d.renewals.map((t) => (
                  <li key={t._id.toString()} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                    <div>
                      <Link href={`/landlord/tenancies/${t._id}`} className="font-medium text-ink-900 hover:underline">{t.tenantName}</Link>
                      <p className="text-xs text-ink-500">{t.unitId?.unitNumber}</p>
                    </div>
                    <span className="text-ink-600">Ends {formatDate(t.endDate)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 py-8 text-center text-sm text-ink-500">No tenancies end in the next 90 days.</p>
            )}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
