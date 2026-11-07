/**
 * Commute + rent "true cost" maths (Section 23.3). Pure and deterministic; all amounts in whole naira.
 * Commute time is reported separately and is never converted into money.
 */
export const WORKING_DAYS_PER_MONTH = 22;
export const STALE_AFTER_DAYS = 90;

export type Affordability = "Comfortable" | "Manageable" | "Stretched" | "High risk";

export interface FareRow {
  fareMinNaira: number;
  fareMaxNaira: number;
  fareTypicalNaira: number;
  durationMinMinutes: number;
  durationMaxMinutes: number;
  durationTypicalMinutes: number;
  peakMultiplier: number;
  dataSource: "field_survey" | "partner" | "crowdsource" | "manual_estimate";
  lastVerifiedAt: Date;
  mode: string;
}

export interface TrueCostInput {
  annualRentNaira: number;
  /** service charge / 12 + electricity + water (+ other monthly charges), already combined. */
  utilitiesMonthlyNaira: number;
  fare: FareRow | null;
  monthlyIncomeNaira?: number | null;
  now?: Date;
}

export interface TrueCostResult {
  rentMonthlyNaira: number;
  utilitiesMonthlyNaira: number;
  commute: null | {
    minNaira: number;
    typicalNaira: number;
    maxNaira: number;
    oneWayMinutes: { min: number; typical: number; max: number };
    weeklyMinutesTypical: number;
    mode: string;
    dataSource: FareRow["dataSource"];
    lastVerifiedAt: string;
    stale: boolean;
    lowConfidence: boolean;
  };
  total: null | { minNaira: number; typicalNaira: number; maxNaira: number };
  affordability: null | { label: Affordability; percentOfIncome: number };
  unavailableReason: null | "no_fare";
}

export function affordabilityLabel(ratio: number): Affordability {
  if (ratio <= 0.3) return "Comfortable";
  if (ratio <= 0.4) return "Manageable";
  if (ratio <= 0.5) return "Stretched";
  return "High risk";
}

export function monthlyCommute(fare: Pick<FareRow, "fareMinNaira" | "fareMaxNaira" | "fareTypicalNaira" | "peakMultiplier">) {
  const trips = 2 * WORKING_DAYS_PER_MONTH;
  return {
    minNaira: Math.round(fare.fareMinNaira * trips),
    typicalNaira: Math.round(fare.fareTypicalNaira * trips),
    maxNaira: Math.round(fare.fareMaxNaira * trips * fare.peakMultiplier),
  };
}

export function isStale(lastVerifiedAt: Date, now = new Date()): boolean {
  return now.getTime() - lastVerifiedAt.getTime() > STALE_AFTER_DAYS * 86400_000;
}

export function computeTrueCost(input: TrueCostInput): TrueCostResult {
  const rentMonthly = Math.round(input.annualRentNaira / 12);
  const utilities = Math.round(input.utilitiesMonthlyNaira);
  const base = { rentMonthlyNaira: rentMonthly, utilitiesMonthlyNaira: utilities };
  if (!input.fare) {
    // Never guess a fare: no route data → no commute, no total, no affordability.
    return { ...base, commute: null, total: null, affordability: null, unavailableReason: "no_fare" };
  }
  const f = input.fare;
  const c = monthlyCommute(f);
  const total = {
    minNaira: rentMonthly + utilities + c.minNaira,
    typicalNaira: rentMonthly + utilities + c.typicalNaira,
    maxNaira: rentMonthly + utilities + c.maxNaira,
  };
  const income = input.monthlyIncomeNaira;
  const affordability =
    income && income > 0 && Number.isFinite(income)
      ? { label: affordabilityLabel(total.typicalNaira / income), percentOfIncome: Math.round((total.typicalNaira / income) * 100) }
      : null;
  return {
    ...base,
    commute: {
      ...c,
      oneWayMinutes: { min: f.durationMinMinutes, typical: f.durationTypicalMinutes, max: f.durationMaxMinutes },
      weeklyMinutesTypical: f.durationTypicalMinutes * 2 * 5,
      mode: f.mode,
      dataSource: f.dataSource,
      lastVerifiedAt: f.lastVerifiedAt.toISOString(),
      stale: isStale(f.lastVerifiedAt, input.now),
      lowConfidence: f.dataSource === "manual_estimate",
    },
    total,
    affordability,
    unavailableReason: null,
  };
}

/** Preferred order when choosing one fare row for a route (used for the search cache). */
export const CACHE_MODE_PREFERENCE = ["mixed", "danfo", "brt", "keke", "ride_hailing"] as const;

export function pickFare<T extends { mode: string }>(rows: T[], preferred?: string | null): T | null {
  if (preferred) {
    const exact = rows.find((r) => r.mode === preferred);
    if (exact) return exact;
  }
  for (const m of CACHE_MODE_PREFERENCE) {
    const r = rows.find((x) => x.mode === m);
    if (r) return r;
  }
  return null;
}
