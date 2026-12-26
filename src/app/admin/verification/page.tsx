import Link from "next/link";
import { AdminAction } from "@/components/admin/admin-action";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { requirePageActor } from "@/server/auth/current";
import { verificationQueue } from "@/server/services/trust";
import { forbiddenUnless } from "../permission";

export const metadata = { title: "Verification queue" };

const TYPE_LABELS: Record<string, string> = { identity: "Identity", ownership: "Property ownership", authority: "Authority to let", address: "Address check", tenancy: "Proof of tenancy" };

export default async function VerificationQueuePage() {
  const actor = await requirePageActor("admin");
  forbiddenUnless(actor, "verification");
  const items = await verificationQueue(actor);
  return (
    <>
      <PageHeader title="Verification queue" description="Only approve what the documents actually show. Documents are deleted automatically after the retention window; decisions are kept and audit-logged." />
      {items.length ? (
        <ul className="space-y-3">
          {items.map((r) => (
            <li key={r._id.toString()} className="rounded-2xl border border-cream-300 bg-white p-5">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0 text-sm">
                  <p className="font-bold text-ink-900">{TYPE_LABELS[r.type]} <StatusBadge status={r.status} className="ml-1 align-middle" /></p>
                  <p className="text-ink-600">{r.userId?.name} · {r.userId?.email} · {r.userId?.role} {r.userId?.identityVerifiedAt ? <Badge tone="green">ID verified</Badge> : null}</p>
                  {r.listingId ? <p className="text-ink-600">Listing: <Link href={`/homes/${r.listingId._id}`} target="_blank" className="font-semibold text-emerald-700 hover:underline">{r.listingId.title}</Link> — {r.listingId.address.line1 ? `${r.listingId.address.line1}, ` : ""}{r.listingId.address.neighbourhood}, {r.listingId.address.city}</p> : null}
                  {r.exitListingId ? <p className="text-ink-600">ExitConnect listing: <Link href={`/exit-connect/${r.exitListingId._id}`} target="_blank" className="font-semibold text-emerald-700 hover:underline">{r.exitListingId.title}</Link> — {r.exitListingId.address.line1 ? `${r.exitListingId.address.line1}, ` : ""}{r.exitListingId.address.neighbourhood}, {r.exitListingId.address.lga}</p> : null}
                  <p className="text-ink-500">Submitted {new Date(r.createdAt).toLocaleString("en-NG")}</p>
                  {r.note ? <p className="mt-1 text-ink-800">“{r.note}”</p> : null}
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {r.documentAssetIds.map((d) => (
                      <li key={d._id.toString()}>
                        <a href={`/api/assets/${d._id}`} target="_blank" rel="noopener noreferrer" className="inline-block rounded-lg bg-cream-100 px-3 py-1.5 text-xs font-semibold text-ink-800 hover:bg-cream-200">{d.displayName}</a>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {r.type === "identity" || r.exitListingId ? (
                    <AdminAction url={`/api/admin/verification/${r._id}`} body={{ decision: "approved" }} label="Approve" variant="primary" />
                  ) : (
                    <AdminAction
                      url={`/api/admin/verification/${r._id}`}
                      body={{ decision: "approved" }}
                      label="Approve"
                      variant="primary"
                      extra={{ name: "level", label: "Badge the evidence supports", options: r.type === "address" ? [["property_verified", "Property verified (documents + address checked)"]] : [["documents_reviewed", "Documents reviewed"], ["property_verified", "Property verified (address also checked)"]] }}
                    />
                  )}
                  <AdminAction url={`/api/admin/verification/${r._id}`} body={{ decision: "more_info" }} label="Ask for more" noteLabel="What's missing (sent to the user)" noteRequired />
                  <AdminAction url={`/api/admin/verification/${r._id}`} body={{ decision: "rejected" }} label="Reject" variant="danger" noteLabel="Reason (sent to the user)" noteRequired />
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="Nothing to review" description="New verification requests will appear here." />
      )}
    </>
  );
}
