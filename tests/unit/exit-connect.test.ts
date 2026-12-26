import { describe, expect, it } from "vitest";
import { EXIT_STATUSES, EXIT_TRANSITIONS, asksForPayment, canTransition, discriminatoryWording, exitCostBreakdown, feeStatements, isAgencyFree, vacancyLabel, withinAvailability, type ExitPricing } from "@/lib/exit-connect";

const pricing = (o: Partial<ExitPricing> = {}): ExitPricing => ({ rentKobo: 1_200_000_00, rentPeriod: "annual", agencyFeeKobo: 0, agreementFeeKobo: 0, legalFeeKobo: 0, cautionFeeKobo: 0, serviceChargeKobo: 0, otherCharges: [], agencyFeeParty: "none", noAgencyFeeConfirmed: false, ...o });

describe("ExitConnect rules", () => {
  it("never lets the outgoing tenant approve a listing or pick the next tenant", () => {
    for (const from of EXIT_STATUSES) {
      for (const to of ["landlord_approved", "reserved", "occupied"] as const) expect(canTransition(from, to, "owner"), `${from} → ${to}`).toBe(false);
    }
    expect(canTransition("draft", "active", "owner")).toBe(false);
    expect(canTransition("pending_landlord_approval", "active", "owner")).toBe(false);
  });
  it("treats taken and withdrawn as final", () => {
    expect(EXIT_TRANSITIONS.occupied).toEqual({});
    expect(EXIT_TRANSITIONS.withdrawn).toEqual({});
  });
  it("adds up every upfront charge", () => {
    const b = exitCostBreakdown(pricing({ agencyFeeKobo: 100, agreementFeeKobo: 200, legalFeeKobo: 300, cautionFeeKobo: 400, serviceChargeKobo: 500, otherCharges: [{ label: "Key", amountKobo: 600 }], agencyFeeParty: "owner" }));
    expect(b.totalKobo).toBe(1_200_000_00 + 2100);
    expect(b.lines).toHaveLength(7);
  });
  it("claims no agency fee only when it was confirmed", () => {
    expect(isAgencyFree(pricing())).toBe(false);
    expect(isAgencyFree(pricing({ noAgencyFeeConfirmed: true }))).toBe(true);
    expect(isAgencyFree(pricing({ noAgencyFeeConfirmed: true, agencyFeeKobo: 5, agencyFeeParty: "owner" }))).toBe(false);
    expect(feeStatements(pricing()).map((f) => f.charged)).toEqual([false, null, null]);
  });
  it("finds discriminatory wording without blocking ordinary sentences", () => {
    for (const t of ["No Igbo please", "Christians only", "only Yoruba tenants", "must be Muslim"]) expect(discriminatoryWording(t), t).toBeTruthy();
    for (const t of ["No smoking indoors", "Close to a church and a mosque", "Only one car can park", "Quiet home, no pets"]) expect(discriminatoryWording(t), t).toBeNull();
  });
  it("flags requests for payment", () => {
    expect(asksForPayment("Pay to my account to hold the flat")).toBe(true);
    expect(asksForPayment("Rent is paid to the landlord every January")).toBe(false);
  });
  it("checks inspection windows in Lagos time", () => {
    const sat = [{ day: 6, from: "10:00", to: "14:00" }];
    expect(withinAvailability(new Date("2027-01-02T09:30:00Z"), sat)).toBe(true); // Saturday 10:30 in Lagos
    expect(withinAvailability(new Date("2027-01-02T08:30:00Z"), sat)).toBe(false);
    expect(withinAvailability(new Date("2027-01-03T09:30:00Z"), sat)).toBe(false);
    expect(withinAvailability(new Date("2027-01-03T09:30:00Z"), [])).toBe(true);
  });
  it("describes when a home is free", () => {
    const t = new Date("2027-01-01T00:00:00Z");
    expect(vacancyLabel("2027-01-01T00:00:00Z", t)).toBe("Available now");
    expect(vacancyLabel("2027-01-11T00:00:00Z", t)).toBe("Free in 10 days");
    expect(vacancyLabel("2027-02-01T00:00:00Z", t)).toBe("Free in 4 weeks");
  });
});
