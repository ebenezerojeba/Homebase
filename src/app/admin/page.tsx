import { Card, CardBody, CardHeader, PageHeader } from "@/components/ui/card";
import { FigureStrip } from "@/components/ui/figures";
import { formatDateTime } from "@/lib/dates";
import { EXIT_PUBLIC_STATUSES } from "@/lib/exit-connect";
import { requirePageActor } from "@/server/auth/current";
import { adminOverview } from "@/server/services/admin";
import { Alert } from "@/components/ui/feedback";
import { connectDb } from "@/server/db";
import { ExitListing, LandlordApproval, Listing, Report, RoomShareListing, RoommateProfile, VerificationRequest, ViewingBooking } from "@/server/models";

/** Aggregate marketplace counts only — no personal data. */
async function marketplaceStats() {
  await connectDb();
  const week = new Date(Date.now() - 7 * 86400_000);
  const [live, pending, newWeek, rooms, profiles, openReports, pendingVerification, viewingsWeek, upcoming, approvals] = await Promise.all([
    Listing.countDocuments({ status: "published" }),
    Listing.countDocuments({ status: "pending_review" }),
    Listing.countDocuments({ createdAt: { $gte: week } }),
    RoomShareListing.countDocuments({ status: "published" }),
    RoommateProfile.countDocuments({ discoverable: true }),
    Report.countDocuments({ status: { $in: ["open", "investigating"] } }),
    VerificationRequest.countDocuments({ status: "pending" }),
    ViewingBooking.countDocuments({ createdAt: { $gte: week } }),
    ExitListing.countDocuments({ status: { $in: EXIT_PUBLIC_STATUSES }, pausedAt: null }),
    LandlordApproval.countDocuments({ status: "pending", expiresAt: { $gt: new Date() } }),
  ]);
  return { live, pending, newWeek, rooms, profiles, openReports, pendingVerification, viewingsWeek, upcoming, approvals };
}

export const metadata = { title: "Operations" };

export default async function AdminHome({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const actor = await requirePageActor("admin");
  const [o, m, { denied }] = await Promise.all([adminOverview(actor), marketplaceStats(), searchParams]);
  const can = (p: string) => (actor.permissions ?? []).includes(p);
  const n = (r: string) => o.users.find((u) => u._id === r)?.n ?? 0;
  return (
    <>
      <PageHeader title="Operations" description="Platform health. Admins can't view tenancy financial records." />
      {denied ? <Alert tone="warning" className="mb-6">Your admin account doesn&apos;t have permission for that section.</Alert> : null}
      <h2 className="mb-3 text-xl font-bold text-ink-900">Needs someone</h2>
      <FigureStrip
        className="mb-10"
        items={[
          { label: "Listings to review", value: m.pending, href: can("moderation") ? "/admin/listings/moderation" : undefined, alert: m.pending > 0 },
          { label: "Open reports", value: m.openReports, href: can("moderation") ? "/admin/reports" : undefined, alert: m.openReports > 0 },
          { label: "Verification requests", value: m.pendingVerification, href: can("verification") ? "/admin/verification" : undefined, alert: m.pendingVerification > 0 },
          { label: "Data requests, 30-day limit", value: o.openRequests, href: "/admin/data-requests", alert: o.openRequests > 0 },
          { label: "Emails that failed", value: o.failedEmails, alert: o.failedEmails > 0 },
        ]}
      />
      <h2 className="mb-3 text-xl font-bold text-ink-900">On the platform</h2>
      <FigureStrip
        items={[
          { label: "Live listings", value: m.live, href: can("moderation") ? "/admin/listings" : undefined },
          { label: "New this week", value: m.newWeek },
          { label: "Upcoming vacancies", value: m.upcoming, href: can("moderation") ? "/admin/exit-connect" : undefined },
          { label: "Waiting for landlords", value: m.approvals, href: can("moderation") ? "/admin/exit-connect?tab=approvals" : undefined },
          { label: "Rooms to share", value: m.rooms },
          { label: "Roommate profiles", value: m.profiles },
          { label: "Inspections this week", value: m.viewingsWeek },
          { label: "Landlords", value: n("landlord"), href: "/admin/users" },
          { label: "Renters", value: n("tenant"), href: "/admin/users" },
        ]}
      />
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Dead jobs" description="Scheduled tasks that exhausted retries" />
          <CardBody>
            {o.deadJobs.length ? (
              <ul className="space-y-2 text-sm">{o.deadJobs.map((j) => <li key={j._id.toString()}><span className="font-mono text-xs">{j.type}</span> · {j.attempts} attempts · {formatDateTime(j.updatedAt)}<span className="block text-xs text-rose-700">{j.lastError}</span></li>)}</ul>
            ) : <p className="text-sm text-ink-500">None.</p>}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Failed webhooks" description="Provider will retry; investigate repeated failures" />
          <CardBody>
            {o.failedWebhooks.length ? (
              <ul className="space-y-2 text-sm">{o.failedWebhooks.map((w) => <li key={w._id.toString()}>{w.provider} · {w.eventType} · {w.reference ?? "—"} · {formatDateTime(w.receivedAt)}<span className="block text-xs text-rose-700">{w.lastError}</span></li>)}</ul>
            ) : <p className="text-sm text-ink-500">None.</p>}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
