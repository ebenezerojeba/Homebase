import Link from "next/link";
import { notFound } from "next/navigation";
import { ExitWizard, type WizardValues } from "@/components/exit/wizard";
import { PageHeader } from "@/components/ui/card";
import { toISODate } from "@/lib/dates";
import { AppError } from "@/lib/errors";
import { isApprovedStatus } from "@/lib/exit-connect";
import { requirePageActor } from "@/server/auth/current";
import { getOwnExit } from "@/server/services/exit-listings";
import { filterOptions } from "@/server/services/market-ui";

export const metadata = { title: "Edit listing" };
const kobo = (n: number) => (n ? n : null);

export default async function EditExitListing({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePageActor("tenant");
  const { id } = await params;
  const [l, opts] = await Promise.all([
    getOwnExit(actor, id).catch((e: unknown) => {
      if (e instanceof AppError) return null;
      throw e;
    }),
    filterOptions(actor),
  ]);
  if (!l || ["reserved", "occupied", "withdrawn"].includes(l.status)) notFound();
  const p = l.pricing;
  const initial: WizardValues = {
    type: l.type,
    tenancyId: l.tenancyId?.toString() ?? "",
    category: l.category,
    title: l.title,
    description: l.description,
    lga: l.address.lga,
    neighbourhood: l.address.neighbourhood,
    line1: l.address.line1 ?? "",
    bedrooms: String(l.bedrooms),
    bathrooms: String(l.bathrooms),
    furnishing: l.furnishing,
    amenities: [...l.amenities],
    neighbourhoodNotes: l.neighbourhoodNotes ?? "",
    rent: p.rentKobo,
    rentPeriod: p.rentPeriod,
    caution: kobo(p.cautionFeeKobo),
    service: kobo(p.serviceChargeKobo),
    agreement: kobo(p.agreementFeeKobo),
    legal: kobo(p.legalFeeKobo),
    agencyFee: kobo(p.agencyFeeKobo),
    agencyFeeParty: p.agencyFeeParty,
    noAgencyFeeConfirmed: p.noAgencyFeeConfirmed,
    thirdPartyName: p.thirdPartyName ?? "",
    otherCharges: p.otherCharges.map((c) => ({ label: c.label, kobo: c.amountKobo })),
    moveOutDate: toISODate(new Date(l.moveOutDate)),
    availableFrom: +new Date(l.availableFrom) === +new Date(l.moveOutDate) ? "" : toISODate(new Date(l.availableFrom)),
    roomType: l.room?.roomType ?? "private_room",
    currentOccupants: l.room ? String(l.room.currentOccupants) : "",
    maxOccupants: l.room ? String(l.room.maxOccupants) : "",
    sharedSpaces: [...(l.room?.sharedSpaces ?? [])],
    houseRules: (l.room?.houseRules ?? []).join("\n"),
    preferences: [...(l.room?.preferences ?? [])],
    reasonForLeaving: l.reasonForLeaving ?? "",
    landlordInformed: l.landlordInformed,
    videoUrls: [...l.videoUrls],
    windows: l.inspectionWindows.map((w) => ({ day: w.day, from: w.from, to: w.to })),
  };
  return (
    <>
      <PageHeader title="Edit listing" description={l.title} back={<Link href={`/tenant/exit-connect/${id}`} className="text-sm font-semibold text-emerald-700 underline underline-offset-4">Back to listing</Link>} />
      <ExitWizard prefills={[]} neighbourhoods={opts.neighbourhoods} initial={initial} listingId={id} termsLocked={isApprovedStatus(l.status)} />
    </>
  );
}
