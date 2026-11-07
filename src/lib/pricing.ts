/**
 * Listing price maths (integer kobo). Shared by the listing service, the cost breakdown UI and the
 * rental cost calculator so every surface shows the same numbers.
 */
export interface PricingInput {
  rentPeriod: "annual" | "quarterly" | "monthly" | "nightly";
  rentKobo: number;
  /** Monthly and quarterly rent: how many periods are paid before moving in. */
  upfrontMonths?: number;
  cautionDepositKobo?: number;
  serviceChargeAnnualKobo?: number;
  electricityMonthlyKobo?: number | null;
  waterMonthlyKobo?: number | null;
  agencyFeeKobo?: number;
  legalFeeKobo?: number;
  otherCharges?: { label: string; amountKobo: number; recurrence: "once" | "annual" | "monthly" }[];
}

export interface CostLine {
  label: string;
  amountKobo: number;
  kind: "rent" | "deposit" | "fee" | "service" | "other";
  note?: string;
}

/** Rent expressed per year (nightly listings: 0 — not comparable to long-term rent). */
export function annualRentKobo(p: Pick<PricingInput, "rentPeriod" | "rentKobo">): number {
  if (p.rentPeriod === "annual") return p.rentKobo;
  if (p.rentPeriod === "quarterly") return p.rentKobo * 4;
  if (p.rentPeriod === "monthly") return p.rentKobo * 12;
  return 0;
}

/** Everything a tenant pays before moving in, itemised. */
export function moveInBreakdown(p: PricingInput): { lines: CostLine[]; totalKobo: number } {
  const lines: CostLine[] = [];
  if (p.rentPeriod === "annual") lines.push({ label: "Rent (first year)", amountKobo: p.rentKobo, kind: "rent" });
  else if (p.rentPeriod === "monthly") {
    const m = Math.max(1, p.upfrontMonths ?? 1);
    lines.push({ label: `Rent (${m} month${m === 1 ? "" : "s"} upfront)`, amountKobo: p.rentKobo * m, kind: "rent" });
  } else if (p.rentPeriod === "quarterly") {
    const q = Math.max(1, p.upfrontMonths ?? 1);
    lines.push({ label: `Rent (${q} quarter${q === 1 ? "" : "s"} upfront)`, amountKobo: p.rentKobo * q, kind: "rent" });
  } else lines.push({ label: "Rent (per night)", amountKobo: p.rentKobo, kind: "rent" });
  if (p.cautionDepositKobo) lines.push({ label: "Caution deposit (refundable)", amountKobo: p.cautionDepositKobo, kind: "deposit" });
  if (p.serviceChargeAnnualKobo) lines.push({ label: "Service charge (annual)", amountKobo: p.serviceChargeAnnualKobo, kind: "service" });
  if (p.agencyFeeKobo) lines.push({ label: "Agency fee", amountKobo: p.agencyFeeKobo, kind: "fee" });
  if (p.legalFeeKobo) lines.push({ label: "Legal / agreement fee", amountKobo: p.legalFeeKobo, kind: "fee" });
  for (const c of p.otherCharges ?? []) {
    if (c.recurrence === "monthly") continue; // recurring monthly costs aren't paid at move-in
    lines.push({ label: c.recurrence === "annual" ? `${c.label} (annual)` : c.label, amountKobo: c.amountKobo, kind: "other" });
  }
  return { lines, totalKobo: lines.reduce((s, l) => s + l.amountKobo, 0) };
}

/** Monthly running costs other than rent: service charge spread monthly + stated utilities + monthly charges. */
export function monthlyUtilitiesKobo(p: PricingInput, defaults: { electricity?: number | null; water?: number | null } = {}): { amountKobo: number; source: "listing" | "zone_default" | "partial" | "none" } {
  const service = Math.round((p.serviceChargeAnnualKobo ?? 0) / 12);
  const monthlyOther = (p.otherCharges ?? []).filter((c) => c.recurrence === "monthly").reduce((s, c) => s + c.amountKobo, 0);
  const elec = p.electricityMonthlyKobo ?? defaults.electricity ?? null;
  const water = p.waterMonthlyKobo ?? defaults.water ?? null;
  const fromListing = p.electricityMonthlyKobo != null && p.waterMonthlyKobo != null;
  const fromDefaults = !fromListing && (elec != null || water != null);
  const source = fromListing ? "listing" : fromDefaults ? (elec != null && water != null ? "zone_default" : "partial") : "none";
  return { amountKobo: service + monthlyOther + (elec ?? 0) + (water ?? 0), source };
}

/** "No agency fee" is shown only when it's true: direct listing or disclosed ₦0 fee, with attested charges. */
export function qualifiesNoAgencyFee(p: { listingType: string; agencyFeeKobo: number; chargesAttested: boolean }): boolean {
  return p.chargesAttested && p.agencyFeeKobo === 0 && (p.listingType === "direct_landlord" || p.listingType === "authorised_representative");
}

/** Rental cost calculator (Section 12). */
export function rentalCost(input: {
  annualRentKobo: number;
  cautionDepositKobo: number;
  serviceChargeAnnualKobo: number;
  electricityMonthlyKobo: number;
  waterMonthlyKobo: number;
  otherOnceKobo: number;
  movingKobo: number;
}) {
  const initial = input.annualRentKobo + input.cautionDepositKobo + input.serviceChargeAnnualKobo + input.otherOnceKobo + input.movingKobo;
  const annualHousing = input.annualRentKobo + input.serviceChargeAnnualKobo + (input.electricityMonthlyKobo + input.waterMonthlyKobo) * 12;
  return { initialKobo: initial, annualHousingKobo: annualHousing, monthlyEquivalentKobo: Math.round(annualHousing / 12) };
}
