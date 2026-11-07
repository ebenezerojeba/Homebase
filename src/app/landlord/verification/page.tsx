import { BadgeCheck, CircleDashed } from "lucide-react";
import { VerificationForm } from "@/components/landlord/verification-form";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader, PageHeader } from "@/components/ui/card";
import { requirePageActor } from "@/server/auth/current";
import { listMyListings } from "@/server/services/listings";
import { myVerification } from "@/server/services/trust";

export const metadata = { title: "Verification" };

const TYPE_LABELS: Record<string, string> = { identity: "Identity", ownership: "Property ownership", authority: "Authority to let", address: "Address check" };

export default async function LandlordVerification() {
  const actor = await requirePageActor("landlord");
  const [v, listings] = await Promise.all([myVerification(actor), listMyListings(actor)]);
  return (
    <>
      <PageHeader title="Verification" description="Verified landlords and listings earn renters' trust. We only show a badge after our team has reviewed your documents." />
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        {[
          ["Email", v.email],
          ["Phone", v.phone],
          ["Identity", v.identity],
        ].map(([l, ok]) => (
          <div key={String(l)} className="flex items-center gap-3 rounded-2xl border border-cream-300 bg-white p-4">
            {ok ? <BadgeCheck className="size-5 text-emerald-700" aria-hidden /> : <CircleDashed className="size-5 text-ink-400" aria-hidden />}
            <div>
              <p className="font-semibold text-ink-900">{l}</p>
              <p className="text-xs text-ink-500">{ok ? "Verified" : l === "Identity" && v.identityPending ? "Under review" : "Not verified"}</p>
            </div>
          </div>
        ))}
      </div>
      <Card className="mb-6">
        <CardHeader title="Submit documents" />
        <CardBody>
          <VerificationForm listings={listings.filter((l) => l.status !== "removed").map((l) => ({ id: l._id.toString(), title: l.title }))} identityDone={v.identity || v.identityPending} allowProperty />
        </CardBody>
      </Card>
      {v.requests.length ? (
        <Card>
          <CardHeader title="Your requests" />
          <CardBody>
            <ul className="divide-y divide-cream-200">
              {v.requests.map((r) => (
                <li key={r._id.toString()} className="py-3 text-sm">
                  <p className="font-semibold text-ink-900">{TYPE_LABELS[r.type]}{r.listingId ? ` · ${r.listingId.title}` : ""} <StatusBadge status={r.status} className="ml-1 align-middle" /></p>
                  <p className="text-ink-500">Submitted {new Date(r.createdAt).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" })}{r.documentsPurgedAt ? " · documents deleted after review" : ""}</p>
                  {r.decisionNote ? <p className="mt-1 text-ink-700">Reviewer: {r.decisionNote}</p> : null}
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      ) : null}
    </>
  );
}
