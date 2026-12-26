import Link from "next/link";
import { ExitListingRows } from "@/components/exit/listing-row";
import { ButtonLink, buttonClass } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/card";
import { requirePageActor } from "@/server/auth/current";
import { listExitEnquiries } from "@/server/services/exit-enquiries";
import { myExitListings } from "@/server/services/exit-listings";
import { EnquiryBadge } from "@/components/exit/labels";

export const metadata = { title: "Moving out" };

export default async function TenantExitConnect() {
  const actor = await requirePageActor("tenant");
  const [mine, sent] = await Promise.all([myExitListings(actor), listExitEnquiries(actor, { box: "sent", page: 1, pageSize: 10 })]);
  return (
    <>
      <PageHeader title="Moving out" description="Announce your home before you leave. Your landlord approves it and chooses who comes next." actions={<><ButtonLink href="/tenant/exit-connect/inspections" variant="outline">My visits</ButtonLink>{mine.length ? <ButtonLink href="/tenant/exit-connect/new">New listing</ButtonLink> : null}</>} />
      {mine.length ? <ExitListingRows items={mine} base="/tenant/exit-connect" /> : (
        <div className="max-w-xl border-y border-cream-300 py-8">
          <h2 className="text-2xl font-bold text-ink-900">Leaving your home?</h2>
          <ol className="mt-4 space-y-2 text-ink-700">
            {["Describe the home and every charge. It takes about ten minutes.", "Add at least three photos you took yourself.", "We ask your landlord to approve. Nothing is approved without them."].map((t, i) => <li key={t} className="grid grid-cols-[1.75rem_1fr]"><span className="display text-lg font-bold text-emerald-700">{i + 1}</span>{t}</li>)}
          </ol>
          <Link href="/tenant/exit-connect/new" className={buttonClass("primary", "lg", "mt-6")}>Announce your move</Link>
        </div>
      )}
      {sent.items.length ? (
        <section className="mt-12">
          <h2 className="mb-3 text-xl font-bold text-ink-900">Homes you&apos;ve asked about</h2>
          <ul className="divide-y divide-cream-300 border-y border-cream-300">
            {sent.items.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span className="min-w-0">{e.listing ? <Link href={`/exit-connect/${e.listing.id}`} className="font-semibold text-ink-900 underline-offset-4 hover:underline">{e.listing.title}</Link> : "Listing removed"}</span>
                <span className="flex items-center gap-3"><EnquiryBadge status={e.status} />{e.conversationId ? <Link href={`/tenant/messages/${e.conversationId}`} className="text-sm font-semibold text-emerald-700 underline underline-offset-4">Chat</Link> : null}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
