import type { IListing } from "@/server/models";
import type { ListingFormValues } from "./listing-form";

const naira = (kobo: number | null | undefined) => (kobo == null ? "" : String(Math.round(kobo / 100)));

/** Stored listing → form values (shared by the landlord and admin edit pages). */
export function toFormValues(l: IListing): ListingFormValues {
  const p = l.pricing;
  return {
    listingType: l.listingType,
    relationship: l.representative?.relationship ?? "caretaker",
    ownerName: l.representative?.ownerName ?? "",
    title: l.title,
    description: l.description,
    category: l.category,
    state: l.address.state,
    city: l.address.city,
    lga: l.address.lga,
    neighbourhood: l.address.neighbourhood,
    line1: l.address.line1 ?? "",
    lat: l.location?.coordinates ? String(l.location.coordinates[1]) : "",
    lng: l.location?.coordinates ? String(l.location.coordinates[0]) : "",
    commuteZoneId: l.commuteZoneId?.toString() ?? "",
    bedrooms: String(l.bedrooms),
    bathrooms: String(l.bathrooms),
    toilets: l.toilets == null ? "" : String(l.toilets),
    furnishing: l.furnishing,
    accommodation: l.accommodation,
    facilities: [...l.facilities],
    rentPeriod: p.rentPeriod,
    rent: naira(p.rentKobo),
    negotiable: Boolean(p.negotiable),
    upfrontMonths: String(p.upfrontMonths ?? 1),
    caution: naira(p.cautionDepositKobo || null),
    serviceCharge: naira(p.serviceChargeAnnualKobo || null),
    electricity: naira(p.electricityMonthlyKobo),
    water: naira(p.waterMonthlyKobo),
    agencyFee: naira(p.agencyFeeKobo || null),
    legalFee: naira(p.legalFeeKobo || null),
    otherCharges: p.otherCharges.map((c) => ({ label: c.label, amount: naira(c.amountKobo), recurrence: c.recurrence })),
    electricitySupply: l.utilitiesInfo?.electricity ?? "",
    electricityBand: l.utilitiesInfo?.electricityBand ?? "",
    waterSupply: l.utilitiesInfo?.water ?? "",
    roadAccess: l.utilitiesInfo?.roadAccess ?? "",
    utilityNotes: l.utilitiesInfo?.notes ?? "",
    availableFrom: new Date(l.availableFrom).toISOString().slice(0, 10),
    videoUrl: l.videoUrl ?? "",
    tourUrl: l.tourUrl ?? "",
  };
}
