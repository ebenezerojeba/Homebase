import Link from "next/link";
import { EnquiryActions, InspectionActions } from "@/components/exit/manage";
import { buttonClass } from "@/components/ui/button";
import { formatDate, formatDateTime } from "@/lib/dates";
import type { ExitStatus } from "@/lib/exit-connect";
import type { listExitEnquiries } from "@/server/services/exit-enquiries";
import type { listInspections } from "@/server/services/exit-inspections";
import { EnquiryBadge, InspectionBadge } from "./labels";

type Enquiry = Awaited<ReturnType<typeof listExitEnquiries>>["items"][number];
type Visit = Awaited<ReturnType<typeof listInspections>>["items"][number];
const box = "divide-y divide-cream-300 border-y border-cream-300";

export function EnquiryList({ items, party, listingStatus }: { items: Enquiry[]; party: "owner" | "landlord"; listingStatus: ExitStatus }) {
  if (!items.length) return <p className="text-ink-600">{party === "owner" ? "Nobody has written yet. We'll notify you when they do." : "Nobody has asked to be considered yet."}</p>;
  return (
    <ul className={box}>
      {items.map((e) => (
        <li key={e.id} className="space-y-3 py-5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h3 className="font-bold text-ink-900">{e.seeker.name}</h3>
            <EnquiryBadge status={e.status} />
            {e.interested ? <span className="text-sm font-semibold text-ink-700">Wants to be the next tenant</span> : <span className="text-sm text-ink-600">Asked a question</span>}
          </div>
          <p className="max-w-prose whitespace-pre-line text-ink-800">{e.message}</p>
          <p className="text-sm text-ink-600">
            {[e.moveInDate ? `Wants to move in ${formatDate(e.moveInDate)}` : null, e.occupants ? `${e.occupants} ${e.occupants === 1 ? "person" : "people"}` : null, e.seeker.identityVerified ? "ID verified" : "ID not verified", `Sent ${formatDate(e.createdAt)}`].filter(Boolean).join(". ")}
          </p>
          {e.decisionNote ? <p className="text-sm text-ink-700">Note: {e.decisionNote}</p> : null}
          <div className="flex flex-wrap gap-2">
            {e.conversationId ? <Link href={`/tenant/messages/${e.conversationId}`} className={buttonClass("outline", "sm")}>Open chat</Link> : null}
            <EnquiryActions id={e.id} name={e.seeker.name} party={party} status={e.status} interested={e.interested} active={e.active} listingStatus={listingStatus} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function InspectionList({ items, party, now }: { items: Visit[]; party: "host" | "seeker"; now: number }) {
  return (
    <ul className={box}>
      {items.map((v) => (
        <li key={v.id} className="flex flex-col gap-3 py-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-1">
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="font-bold text-ink-900">{formatDateTime(v.startsAt)}</span> <InspectionBadge status={v.status} /></p>
            {party === "host" ? <p className="text-ink-700">{v.visitor.name}{v.visitor.identityVerified ? ", ID verified" : ""}</p> : v.listing ? <p><Link href={`/exit-connect/${v.listing.id}`} className="font-semibold text-emerald-700 underline underline-offset-4">{v.listing.title}</Link></p> : null}
            {party === "seeker" && v.listing ? <p className="text-sm text-ink-700">{v.listing.line1 ? <strong className="text-ink-900">{v.listing.line1}, </strong> : null}{v.listing.neighbourhood}, {v.listing.lga}{v.listing.line1 ? "" : ". You'll get the street address once the visit is confirmed."}</p> : null}
            {v.note ? <p className="text-sm text-ink-700">“{v.note}”</p> : null}
            {v.reason ? <p className="text-sm text-ink-600">{v.reason}</p> : null}
          </div>
          <InspectionActions id={v.id} status={v.status} past={v.past} party={party} now={now} />
        </li>
      ))}
    </ul>
  );
}
