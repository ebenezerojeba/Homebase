import Link from "next/link";
import { AdminAction } from "@/components/admin/admin-action";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader, PageHeader } from "@/components/ui/card";
import { formatKobo } from "@/lib/money";
import { requirePageActor } from "@/server/auth/current";
import { moderationQueue, suspiciousAccounts } from "@/server/services/trust";
import { forbiddenUnless } from "../permission";

export const metadata = { title: "Listing moderation" };

const FLAG_LABELS: Record<string, string> = { duplicate_image: "Photo reused from another account", many_reports: "Reported by several people" };

export default async function ModerationPage() {
  const actor = await requirePageActor("admin");
  forbiddenUnless(actor, "moderation");
  const [{ pending, flagged }, suspicious] = await Promise.all([moderationQueue(actor), suspiciousAccounts(actor)]);
  return (
    <>
      <PageHeader title="Listing moderation" description="Approve new listings, investigate flags and review accounts showing scam signals." />
      <Card className="mb-6">
        <CardHeader title={`Awaiting review (${pending.length})`} />
        <CardBody>
          {pending.length ? (
            <ul className="divide-y divide-cream-200">
              {pending.map((l) => (
                <li key={l._id.toString()} className="flex flex-col gap-3 py-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 text-sm">
                    <Link href={`/homes/${l._id}`} target="_blank" className="font-bold text-ink-900 hover:underline">{l.title}</Link>
                    <p className="text-ink-600">{l.address.neighbourhood}, {l.address.city} · <span className="tabular">{formatKobo(l.pricing.rentKobo).replace(/\.00$/, "")}/{l.pricing.rentPeriod}</span> · {l.imageAssetIds.length} photos · {l.listingType === "authorised_representative" ? "Representative" : "Direct landlord"}</p>
                    <p className="text-ink-500">{l.landlordId?.name} ({l.landlordId?.email}) · joined {l.landlordId?.createdAt ? new Date(l.landlordId.createdAt).toLocaleDateString("en-NG") : "?"} {l.landlordId?.identityVerifiedAt ? <Badge tone="green">ID verified</Badge> : <Badge>ID not verified</Badge>}</p>
                    {l.flags.map((f) => <Badge key={f} tone="amber" className="mr-1 mt-1">{FLAG_LABELS[f] ?? f}</Badge>)}
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <AdminAction url={`/api/admin/listings/${l._id}`} body={{ action: "approve" }} label="Approve" variant="primary" />
                    <AdminAction url={`/api/admin/listings/${l._id}`} body={{ action: "reject" }} label="Request changes" noteLabel="What needs changing (sent to the landlord)" noteRequired />
                    <AdminAction url={`/api/admin/listings/${l._id}`} body={{ action: "remove" }} label="Remove" variant="danger" noteLabel="Reason (sent to the landlord)" noteRequired />
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-ink-600">Nothing waiting.</p>}
        </CardBody>
      </Card>

      <Card className="mb-6">
        <CardHeader title={`Flagged listings (${flagged.length})`} description="Flags are signals for investigation, not proof. Clearing flags is logged." />
        <CardBody>
          {flagged.length ? (
            <ul className="divide-y divide-cream-200">
              {flagged.map((l) => (
                <li key={l._id.toString()} className="flex flex-col gap-3 py-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="text-sm">
                    <Link href={`/homes/${l._id}`} target="_blank" className="font-bold text-ink-900 hover:underline">{l.title}</Link> <StatusBadge status={l.status} />
                    <p className="text-ink-500">{l.landlordId?.name} ({l.landlordId?.email})</p>
                    {l.flags.map((f) => <Badge key={f} tone="amber" className="mr-1 mt-1">{FLAG_LABELS[f] ?? f}</Badge>)}
                  </div>
                  <div className="flex gap-2">
                    <AdminAction url={`/api/admin/listings/${l._id}`} body={{ action: "clear_flags" }} label="Clear flags" noteLabel="Why these flags are resolved" />
                    <AdminAction url={`/api/admin/listings/${l._id}`} body={{ action: "remove" }} label="Remove" variant="danger" noteLabel="Reason (sent to the landlord)" noteRequired />
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-ink-600">No flagged listings.</p>}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Accounts to look at" description="Heuristic signals only. Investigate before acting; suspend from Users if needed." />
        <CardBody>
          {suspicious.length ? (
            <ul className="divide-y divide-cream-200">
              {suspicious.map(({ user, signals }) => (
                <li key={user._id.toString()} className="py-3 text-sm">
                  <p className="font-semibold text-ink-900">{user.name} <span className="font-normal text-ink-500">· {user.email} · {user.role}</span> <StatusBadge status={user.status} /></p>
                  <ul className="mt-1 list-disc pl-5 text-ink-700">{signals.map((s) => <li key={s}>{s}</li>)}</ul>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-ink-600">No accounts currently show these signals.</p>}
        </CardBody>
      </Card>
    </>
  );
}
