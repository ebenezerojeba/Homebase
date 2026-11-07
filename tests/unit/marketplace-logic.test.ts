import { describe, expect, it } from "vitest";
import { annualRentKobo, moveInBreakdown, monthlyUtilitiesKobo, qualifiesNoAgencyFee, rentalCost } from "@/lib/pricing";
import { matchRoommates, type MatchProfile } from "@/lib/roommate-match";
import { affordabilityLabel, computeTrueCost, pickFare, type FareRow } from "@/lib/true-cost";
import { safeTourUrl, videoEmbedUrl } from "@/lib/marketplace";

const fare: FareRow = {
  fareMinNaira: 400,
  fareMaxNaira: 900,
  fareTypicalNaira: 600,
  durationMinMinutes: 40,
  durationMaxMinutes: 110,
  durationTypicalMinutes: 60,
  peakMultiplier: 1.5,
  dataSource: "manual_estimate",
  lastVerifiedAt: new Date("2026-10-01T00:00:00Z"),
  mode: "mixed",
};
const now = new Date("2026-11-01T00:00:00Z");

describe("computeTrueCost", () => {
  it("adds rent/12, utilities and commute (22 working days × 2 trips) as a range", () => {
    const r = computeTrueCost({ annualRentNaira: 2_400_000, utilitiesMonthlyNaira: 35_000, fare, monthlyIncomeNaira: 800_000, now });
    expect(r.rentMonthlyNaira).toBe(200_000);
    expect(r.commute).toMatchObject({ minNaira: 400 * 44, typicalNaira: 600 * 44, maxNaira: 900 * 44 * 1.5 });
    expect(r.total).toEqual({ minNaira: 200_000 + 35_000 + 17_600, typicalNaira: 200_000 + 35_000 + 26_400, maxNaira: 200_000 + 35_000 + 59_400 });
    expect(r.commute?.weeklyMinutesTypical).toBe(600);
    expect(r.affordability).toEqual({ label: "Manageable", percentOfIncome: 33 });
    expect(r.commute?.stale).toBe(false);
    expect(r.commute?.lowConfidence).toBe(true);
  });

  it("never guesses when the fare is missing", () => {
    const r = computeTrueCost({ annualRentNaira: 1_200_000, utilitiesMonthlyNaira: 0, fare: null, monthlyIncomeNaira: 500_000 });
    expect(r.commute).toBeNull();
    expect(r.total).toBeNull();
    expect(r.affordability).toBeNull();
    expect(r.unavailableReason).toBe("no_fare");
  });

  it("hides affordability when income is zero or missing (no Infinity)", () => {
    expect(computeTrueCost({ annualRentNaira: 1_200_000, utilitiesMonthlyNaira: 0, fare, monthlyIncomeNaira: 0 }).affordability).toBeNull();
    expect(computeTrueCost({ annualRentNaira: 1_200_000, utilitiesMonthlyNaira: 0, fare }).affordability).toBeNull();
    expect(JSON.stringify(computeTrueCost({ annualRentNaira: 1, utilitiesMonthlyNaira: 0, fare, monthlyIncomeNaira: 0 }))).not.toMatch(/Infinity|NaN/);
  });

  it("applies the peak multiplier only to the maximum", () => {
    const r = computeTrueCost({ annualRentNaira: 0, utilitiesMonthlyNaira: 0, fare: { ...fare, peakMultiplier: 2 } });
    expect(r.commute?.maxNaira).toBe(900 * 44 * 2);
    expect(r.commute?.minNaira).toBe(400 * 44);
  });

  it("marks data older than 90 days as stale", () => {
    const old = { ...fare, lastVerifiedAt: new Date("2026-07-01T00:00:00Z") };
    expect(computeTrueCost({ annualRentNaira: 0, utilitiesMonthlyNaira: 0, fare: old, now }).commute?.stale).toBe(true);
  });

  it("affordability label boundaries", () => {
    expect(affordabilityLabel(0.3)).toBe("Comfortable");
    expect(affordabilityLabel(0.3001)).toBe("Manageable");
    expect(affordabilityLabel(0.4)).toBe("Manageable");
    expect(affordabilityLabel(0.4001)).toBe("Stretched");
    expect(affordabilityLabel(0.5)).toBe("Stretched");
    expect(affordabilityLabel(0.5001)).toBe("High risk");
  });

  it("picks the requested mode, else falls back in a fixed order", () => {
    const rows = [{ mode: "ride_hailing" }, { mode: "danfo" }];
    expect(pickFare(rows, "ride_hailing")?.mode).toBe("ride_hailing");
    expect(pickFare(rows, "brt")?.mode).toBe("danfo");
    expect(pickFare([], "mixed")).toBeNull();
  });
});

describe("listing pricing", () => {
  const p = {
    rentPeriod: "annual" as const,
    rentKobo: 1_500_000_00,
    cautionDepositKobo: 150_000_00,
    serviceChargeAnnualKobo: 120_000_00,
    agencyFeeKobo: 0,
    legalFeeKobo: 50_000_00,
    otherCharges: [{ label: "Estate due", amountKobo: 10_000_00, recurrence: "monthly" as const }, { label: "Key deposit", amountKobo: 5_000_00, recurrence: "once" as const }],
    electricityMonthlyKobo: 20_000_00,
    waterMonthlyKobo: null,
  };
  it("itemises the move-in total (monthly charges excluded)", () => {
    const b = moveInBreakdown(p);
    expect(b.totalKobo).toBe(1_500_000_00 + 150_000_00 + 120_000_00 + 50_000_00 + 5_000_00);
    expect(b.lines.map((l) => l.label)).not.toContain("Estate due");
  });
  it("monthly listings pay the stated months upfront", () => {
    expect(moveInBreakdown({ rentPeriod: "monthly", rentKobo: 100_000_00, upfrontMonths: 6 }).totalKobo).toBe(600_000_00);
    expect(annualRentKobo({ rentPeriod: "monthly", rentKobo: 100_000_00 })).toBe(1_200_000_00);
    expect(annualRentKobo({ rentPeriod: "nightly", rentKobo: 50_000_00 })).toBe(0);
  });
  it("utilities: listing figures, then zone defaults, labelled", () => {
    expect(monthlyUtilitiesKobo(p, { water: 5_000_00 })).toEqual({ amountKobo: 10_000_00 + 10_000_00 + 20_000_00 + 5_000_00, source: "zone_default" });
    expect(monthlyUtilitiesKobo({ rentPeriod: "annual", rentKobo: 1 }).source).toBe("none");
  });
  it("'No agency fee' only when true and charges are attested", () => {
    expect(qualifiesNoAgencyFee({ listingType: "direct_landlord", agencyFeeKobo: 0, chargesAttested: true })).toBe(true);
    expect(qualifiesNoAgencyFee({ listingType: "direct_landlord", agencyFeeKobo: 0, chargesAttested: false })).toBe(false);
    expect(qualifiesNoAgencyFee({ listingType: "authorised_representative", agencyFeeKobo: 100, chargesAttested: true })).toBe(false);
  });
  it("rental cost calculator", () => {
    const r = rentalCost({ annualRentKobo: 1_200_000_00, cautionDepositKobo: 100_000_00, serviceChargeAnnualKobo: 0, electricityMonthlyKobo: 10_000_00, waterMonthlyKobo: 0, otherOnceKobo: 0, movingKobo: 50_000_00 });
    expect(r).toEqual({ initialKobo: 1_350_000_00, annualHousingKobo: 1_320_000_00, monthlyEquivalentKobo: 110_000_00 });
  });
});

describe("roommate matching", () => {
  const base: MatchProfile = {
    budgetMinMonthlyKobo: 80_000_00,
    budgetMaxMonthlyKobo: 150_000_00,
    preferredAreas: ["Yaba", "Surulere"],
    commuteZoneIds: [],
    institutionId: "u1",
    moveInDate: new Date("2027-01-01"),
    arrangement: "own_room",
    lifestyle: { cleanliness: 4, smoking: "never", pets: "no_pets", sleep: "early", guests: "rarely", noise: "quiet", cooking: "daily" },
  };
  it("identical profiles score 100", () => {
    expect(matchRoommates(base, base).score).toBe(100);
  });
  it("is symmetric and penalises real conflicts", () => {
    const other: MatchProfile = { ...base, budgetMinMonthlyKobo: 300_000_00, budgetMaxMonthlyKobo: 400_000_00, preferredAreas: ["Lekki"], institutionId: null, lifestyle: { ...base.lifestyle, smoking: "yes", pets: "have_pets", sleep: "late" } };
    const a = matchRoommates(base, other);
    expect(a.score).toBe(matchRoommates(other, base).score);
    expect(a.score).toBeLessThan(45);
    expect(a.budget.compatible).toBe(false);
    expect(a.differences).toEqual(expect.arrayContaining(["Budget", "Smoking", "Pets", "Sleep schedule"]));
  });
  it("has no inputs for protected attributes", () => {
    expect(Object.keys(base).sort()).toEqual(["arrangement", "budgetMaxMonthlyKobo", "budgetMinMonthlyKobo", "commuteZoneIds", "institutionId", "lifestyle", "moveInDate", "preferredAreas"]);
  });
});

describe("media links", () => {
  it("only embeds YouTube/Vimeo and allow-listed tour hosts", () => {
    expect(videoEmbedUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(videoEmbedUrl("https://vimeo.com/123456")).toBe("https://player.vimeo.com/video/123456");
    expect(videoEmbedUrl("https://evil.example/video")).toBeNull();
    expect(videoEmbedUrl("javascript:alert(1)")).toBeNull();
    expect(safeTourUrl("https://my.matterport.com/show/?m=abc")).toContain("matterport");
    expect(safeTourUrl("https://evil.example/tour")).toBeNull();
  });
});

describe("Lagos launch", () => {
  it("only accepts listings and room shares in launch states", async () => {
    const { listingInput } = await import("@/server/services/listings");
    const { roomShareInput } = await import("@/server/services/roommates");
    const { LAUNCH_STATES, isLaunchState } = await import("@/lib/launch");
    expect(LAUNCH_STATES).toEqual(["Lagos"]);
    expect(isLaunchState("Lagos")).toBe(true);
    expect(isLaunchState("Oyo")).toBe(false);
    const address = (state: string) => ({ state, city: "Ibadan", lga: "Ibadan North", neighbourhood: "Bodija" });
    const listingShape = listingInput.safeParse({ address: address("Oyo") });
    expect(listingShape.success).toBe(false);
    expect(JSON.stringify(listingShape.error?.issues)).toContain("only open in Lagos");
    const room = roomShareInput.safeParse({ address: address("Oyo") });
    expect(JSON.stringify(room.error?.issues)).toContain("only open in Lagos");
  });
});
