import Link from "next/link";
import { ApprovalBadge, ExitStatusBadge } from "@/components/exit/labels";
import { EnquiryList, InspectionList } from "@/components/exit/lists";
import { ApprovalRequest, ListingControls, PhotoManager, ProofUpload } from "@/components/exit/manage";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { formatDate } from "@/lib/dates";
import { APPROVAL_LABELS, EXIT_CATEGORY_LABELS, EXIT_MIN_PHOTOS, isPublicStatus, type ApprovalStatus, type ExitStatus } from "@/lib/exit-connect";
import { formatKobo } from "@/lib/money";
import type { Actor } from "@/server/auth/actor";
import { listExitEnquiries } from "@/server/services/exit-enquiries";
import { listInspections } from "@/server/services/exit-inspections";
import type { getManagedExit } from "@/server/services/exit-listings";

const APPROVAL_HISTORY: Record<ApprovalStatus, string> = { pending: "Waiting for an answer", approved: "Approved", rejected: "Declined", superseded: "Replaced by a newer request", expired: "Expired without an answer", revoked: "Approval withdrawn" };
const h2 = "text-2xl font-bold tracking-[-0.01em] text-ink-900";

/** What the owner should know or do next, in one sentence. */
function nextStep(status: ExitStatus, party: "owner" | "landlord", photos: number): string {
  if (party === "landlord") {
    return ({ landlord_approved: "You approved this listing. Choose a tenant below when you're ready.", active: "Open for visits. Choose a tenant below when you're ready.", reserved: "You've chosen a tenant. Mark the home as taken once they've signed.", occupied: "This home is let and the listing is closed.", pending_landlord_approval: "Your tenant is waiting for your decision.", landlord_rejected: "You declined this listing, so it isn't shown." } as Partial<Record<ExitStatus, string>>)[status] ?? "This listing isn't shown to anyone.";
  }
  switch (status) {
    case "draft": return photos < EXIT_MIN_PHOTOS ? "Next: add photos, then ask your landlord to approve." : "Next: ask your landlord to approve. The listing goes live, marked as pending, when you do.";
    case "pending_landlord_approval": return "Live and marked “approval pending”. People can write to you. Visits open once your landlord approves.";
    case "landlord_approved": return "Your landlord approved. Open it for inspections when you're ready to show people round.";
    case "landlord_rejected": return "Your landlord declined, so it isn't shown. Talk to them, make any changes, then ask again.";
    case "active": return "Live and open for visits. Recommend people you'd trust with the place; your landlord decides.";
    case "reserved": return "Your landlord has chosen the next tenant. There's nothing more for you to do.";
    case "occupied": return "This home has been let. Good luck in your next place.";
    case "expired": return "This listing expired. Renew it if the home is still free.";
    default: return "This listing is closed.";
  }
}

export async function ManageExit({ actor, data }: { actor: Actor; data: Awaited<ReturnType<typeof getManagedExit>> }) {
  const { listing: l, images, breakdown, approvals } = data;
  const party = data.party === "landlord" ? "landlord" : "owner";
  const id = l._id.toString();
  const closed = ["occupied", "withdrawn"].includes(l.status);
  const editable = party === "owner" && !closed && l.status !== "reserved";
  const seesPeople = l.status !== "draft" && !(party === "landlord" && !l.approvedAt);
  const [enquiries, visits] = await Promise.all([
    seesPeople ? listExitEnquiries(actor, { box: "received", listingId: id, page: 1, pageSize: 50 }) : null,
    seesPeople ? listInspections(actor, { box: "hosting", listingId: id, page: 1, pageSize: 50 }) : null,
  ]);
  const canAsk = party === "owner" && ["draft", "pending_landlord_approval", "landlord_rejected"].includes(l.status);
  return (
    <>
      <PageHeader
        back={<Link href={party === "owner" ? "/tenant/exit-connect" : "/landlord/exit-connect"} className="text-sm font-semibold text-emerald-700 underline underline-offset-4">All listings</Link>}
        title={l.title}
        description={`${EXIT_CATEGORY_LABELS[l.type]} in ${l.address.neighbourhood}, free ${formatDate(l.availableFrom)}`}
        actions={<>{isPublicStatus(l.status) ? <ButtonLink href={`/exit-connect/${id}`} variant="outline">View listing</ButtonLink> : null}{editable ? <ButtonLink href={`/tenant/exit-connect/${id}/edit`} variant="outline">Edit</ButtonLink> : null}</>}
      />
      <section aria-label="Status" className="rounded-2xl bg-lagoon-100 p-5">
        <div className="flex flex-wrap gap-2"><ExitStatusBadge status={l.status} paused={Boolean(l.pausedAt)} />{l.approvalLevel !== "none" ? <ApprovalBadge level={l.approvalLevel} /> : null}</div>
        <p className="mt-3 max-w-prose text-lg text-ink-900">{l.pausedAt ? "Paused. Nobody can find this listing until you show it again." : nextStep(l.status, party, images.length)}</p>
        {l.approvalLevel === "unconfirmed" ? <p className="mt-1 max-w-prose text-sm text-ink-700">{party === "landlord" ? <>Renters see “{APPROVAL_LABELS.unconfirmed.label}”. <Link href="/landlord/verification" className="font-semibold text-emerald-700 underline underline-offset-4">Verify your identity</Link> to change that.</> : "Renters see that we haven't confirmed who the landlord is. That changes when your landlord verifies their ID."}</p> : null}
        {!closed ? <div className="mt-4"><ListingControls listingId={id} status={l.status} paused={Boolean(l.pausedAt)} party={party} /></div> : null}
      </section>
      {l.moderation?.at ? <Alert tone="error" className="mt-6" title="Homebase removed this listing">{l.moderation.note}</Alert> : null}

      <div className="mt-10 grid gap-12 lg:grid-cols-[1.6fr_1fr]">
        <div className="min-w-0 space-y-12">
          {editable || images.length ? (
            <section aria-labelledby="photos" className="space-y-4">
              <h2 id="photos" className={h2}>Photos</h2>
              {editable ? <PhotoManager listingId={id} images={images} title={l.title} /> : (
                <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">{images.map((i, n) => <li key={i.id} className="aspect-square overflow-hidden rounded-xl bg-cream-200">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={i.url} alt={`Photo ${n + 1} of ${l.title}`} loading="lazy" className="size-full object-cover" /></li>)}</ul>
              )}
            </section>
          ) : null}
          {canAsk ? (
            <section aria-labelledby="ask" className="space-y-4">
              <h2 id="ask" className={h2}>Landlord approval</h2>
              <ApprovalRequest listingId={id} viaTenancy={Boolean(l.tenancyId)} ready={images.length >= EXIT_MIN_PHOTOS} resend={l.status === "pending_landlord_approval"} />
            </section>
          ) : null}
          {enquiries ? <section aria-labelledby="people" className="space-y-4"><h2 id="people" className={h2}>{party === "owner" ? "Enquiries" : "People who want this home"}</h2><EnquiryList items={enquiries.items} party={party} listingStatus={l.status} /></section> : null}
          {visits ? <section aria-labelledby="visits" className="space-y-4"><h2 id="visits" className={h2}>Visits</h2>{visits.items.length ? <InspectionList items={visits.items} party="host" now={new Date().getTime()} /> : <p className="text-ink-600">No visits requested yet.</p>}</section> : null}
        </div>
        <aside className="space-y-8 text-sm">
          <section>
            <h2 className="text-lg font-bold text-ink-900">To move in</h2>
            <dl className="mt-2 divide-y divide-cream-300 border-y border-cream-300">
              {breakdown.lines.map((x) => <div key={x.label} className="flex justify-between gap-4 py-2"><dt className="text-ink-700">{x.label}</dt><dd className="tabular font-semibold text-ink-900">{formatKobo(x.amountKobo)}</dd></div>)}
              <div className="flex justify-between gap-4 py-2 font-bold text-ink-900"><dt>Total</dt><dd className="tabular">{formatKobo(breakdown.totalKobo)}</dd></div>
            </dl>
          </section>
          <section>
            <h2 className="text-lg font-bold text-ink-900">So far</h2>
            <p className="mt-1 text-ink-700">{l.stats.views} view{l.stats.views === 1 ? "" : "s"}, {l.stats.enquiries} enquir{l.stats.enquiries === 1 ? "y" : "ies"}, {l.stats.inspections} visit{l.stats.inspections === 1 ? "" : "s"} requested.</p>
          </section>
          {party === "owner" && !closed ? (
            <section className="space-y-2">
              <h2 className="text-lg font-bold text-ink-900">Prove you live here</h2>
              {l.checks?.tenancy ? <p className="text-ink-700">Confirmed {formatDate(l.checks.tenancy.at)}. Your listing says so.</p> : <><p className="text-ink-700">Listings from confirmed tenants say so, which helps people trust you.</p><ProofUpload listingId={id} type="tenancy" label="Send proof of tenancy" /></>}
            </section>
          ) : null}
          {party === "landlord" && l.approvedAt && !closed ? (
            <section className="space-y-2">
              <h2 className="text-lg font-bold text-ink-900">Ownership</h2>
              {l.checks?.ownership ? <p className="text-ink-700">Documents reviewed {formatDate(l.checks.ownership.at)}.</p> : <><p className="text-ink-700">Send your ownership documents so the listing can say they were reviewed.</p><ProofUpload listingId={id} type="ownership" label="Send ownership documents" /></>}
            </section>
          ) : null}
          {approvals.length ? (
            <section>
              <h2 className="text-lg font-bold text-ink-900">Approval history</h2>
              <ol className="mt-2 space-y-3">
                {approvals.map((a) => (
                  <li key={a.id} className="border-l-2 border-cream-300 pl-3">
                    <p className="font-semibold text-ink-900">{APPROVAL_HISTORY[a.status]}</p>
                    <p className="text-ink-600">{a.landlordName}{a.landlordEmail ? `, ${a.landlordEmail}` : ""}</p>
                    <p className="text-ink-600">{a.decidedAt ? `Answered ${formatDate(a.decidedAt)}` : a.status === "pending" ? `Sent ${formatDate(a.createdAt)}, expires ${formatDate(a.expiresAt)}` : `Sent ${formatDate(a.createdAt)}`}</p>
                    {a.note ? <p className="text-ink-800">“{a.note}”</p> : null}
                  </li>
                ))}
              </ol>
            </section>
          ) : null}
        </aside>
      </div>
    </>
  );
}
