import Link from "next/link";
import { ApprovalDecision } from "@/components/exit/approval-decision";
import { ApprovalSummary } from "@/components/exit/approval-summary";
import { ExitListingRows } from "@/components/exit/listing-row";
import { PageHeader } from "@/components/ui/card";
import { Alert, EmptyState } from "@/components/ui/feedback";
import { formatDate } from "@/lib/dates";
import { requirePageActor } from "@/server/auth/current";
import { landlordApprovals } from "@/server/services/exit-approvals";
import { myExitListings } from "@/server/services/exit-listings";

export const metadata = { title: "Tenants moving out" };

export default async function LandlordExitConnect() {
  const actor = await requirePageActor("landlord");
  const [approvals, listings] = await Promise.all([landlordApprovals(actor), myExitListings(actor)]);
  const pending = approvals.filter((a) => a.status === "pending");
  const decided = listings.filter((l) => l.status !== "pending_landlord_approval");
  return (
    <>
      <PageHeader title="Tenants moving out" description="Your tenants can announce a home before they leave. You approve each listing and choose the next tenant." />
      {pending.length && !actor.emailVerified ? <Alert tone="warning" className="mb-6" title="Verify your email to answer">You can read requests now and decide once your email is verified.</Alert> : null}
      {pending.map((a) => (
        <section key={a.id} aria-labelledby={`a-${a.id}`} className="mb-10 overflow-hidden rounded-2xl border-2 border-ink-900 bg-white">
          <header className="bg-danfo-100 px-5 py-4">
            <h2 id={`a-${a.id}`} className="text-2xl font-bold text-ink-900">{a.tenantName} is waiting for your answer</h2>
            <p className="text-sm text-ink-800">Sent {formatDate(a.createdAt)}. Expires {formatDate(a.expiresAt)}.</p>
          </header>
          <div className="grid gap-8 p-5 lg:grid-cols-[1.4fr_1fr]"><ApprovalSummary a={a} /><ApprovalDecision approvalId={a.id} listingId={a.listingId} tenantName={a.tenantName} /></div>
        </section>
      ))}
      {decided.length ? (
        <section aria-labelledby="listings"><h2 id="listings" className="mb-3 text-xl font-bold text-ink-900">Listings you&apos;ve answered</h2><ExitListingRows items={decided} base="/landlord/exit-connect" /></section>
      ) : pending.length ? null : <EmptyState title="No requests yet" description="When a tenant tells us they're leaving one of your homes, the request appears here and by email." />}
      <p className="mt-8 text-sm text-ink-600">Have an empty home yourself? <Link href="/landlord/listings/new" className="font-semibold text-emerald-700 underline underline-offset-4">Create your own listing</Link>. It appears alongside upcoming vacancies automatically.</p>
    </>
  );
}
