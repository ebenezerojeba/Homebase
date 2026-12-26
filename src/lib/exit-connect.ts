/**
 * ExitConnect vocabulary and rules shared by the server, the UI and the tests.
 *
 * Three categories appear in ExitConnect discovery:
 *  - upcoming_vacancy : an outgoing tenant announces a home before they leave (ExitListing)
 *  - room_replacement : a tenant looks for someone to take over a room (ExitListing)
 *  - direct_landlord  : a landlord's own listing (the existing Listing model, never copied)
 */
import { moveInBreakdown, type CostLine } from "./pricing";

export const EXIT_LISTING_TYPES = ["upcoming_vacancy", "room_replacement"] as const;
export type ExitListingType = (typeof EXIT_LISTING_TYPES)[number];
export const EXIT_CATEGORIES = ["upcoming_vacancy", "direct_landlord", "room_replacement"] as const;
export type ExitCategory = (typeof EXIT_CATEGORIES)[number];
export const EXIT_CATEGORY_LABELS: Record<ExitCategory, string> = {
  upcoming_vacancy: "Upcoming vacancy",
  direct_landlord: "Direct from landlord",
  room_replacement: "Room replacement",
};

/* ============================== Status machine ============================== */

export const EXIT_STATUSES = ["draft", "pending_landlord_approval", "landlord_approved", "landlord_rejected", "active", "reserved", "occupied", "withdrawn", "expired"] as const;
export type ExitStatus = (typeof EXIT_STATUSES)[number];
/** owner = the outgoing tenant; landlord = the person who holds the decision; system = scheduled jobs. */
export type ExitParty = "owner" | "landlord" | "admin" | "system";

export const EXIT_STATUS_LABELS: Record<ExitStatus, string> = {
  draft: "Draft",
  pending_landlord_approval: "Landlord approval pending",
  landlord_approved: "Landlord approved",
  landlord_rejected: "Landlord declined",
  active: "Open for inspections",
  reserved: "Reserved",
  occupied: "Taken",
  withdrawn: "Withdrawn",
  expired: "Expired",
};

/**
 * Every allowed status change and who may make it. Anything missing is refused.
 * The outgoing tenant never appears on a change that approves a listing or chooses the next tenant.
 */
export const EXIT_TRANSITIONS: Record<ExitStatus, Partial<Record<ExitStatus, readonly ExitParty[]>>> = {
  draft: { pending_landlord_approval: ["owner"], withdrawn: ["owner", "admin"] },
  pending_landlord_approval: {
    landlord_approved: ["landlord"],
    landlord_rejected: ["landlord"],
    draft: ["owner", "system"],
    withdrawn: ["owner", "admin"],
    expired: ["system"],
  },
  landlord_approved: {
    active: ["owner", "landlord"],
    reserved: ["landlord"],
    occupied: ["landlord"],
    landlord_rejected: ["landlord"],
    draft: ["owner"],
    withdrawn: ["owner", "admin"],
    expired: ["system"],
  },
  landlord_rejected: { draft: ["owner"], pending_landlord_approval: ["owner"], withdrawn: ["owner", "admin"] },
  active: {
    reserved: ["landlord"],
    occupied: ["landlord"],
    landlord_rejected: ["landlord"],
    draft: ["owner"],
    withdrawn: ["owner", "admin"],
    expired: ["system"],
  },
  // Once the landlord has chosen someone, the outgoing tenant can no longer pull the listing.
  reserved: { active: ["landlord", "system"], occupied: ["landlord"], landlord_rejected: ["landlord"], withdrawn: ["admin"] },
  occupied: {},
  withdrawn: {},
  expired: { active: ["owner", "landlord"], draft: ["owner"], withdrawn: ["owner", "admin"] },
};

export function canTransition(from: ExitStatus, to: ExitStatus, by: ExitParty): boolean {
  return EXIT_TRANSITIONS[from][to]?.includes(by) ?? false;
}

/** Shown in public search. Pending listings are shown, always labelled as not yet approved. */
export const EXIT_PUBLIC_STATUSES = ["pending_landlord_approval", "landlord_approved", "active", "reserved"] as const satisfies readonly ExitStatus[];
/** The landlord has said yes and has not taken it back. */
export const EXIT_APPROVED_STATUSES = ["landlord_approved", "active", "reserved", "occupied"] as const satisfies readonly ExitStatus[];
/** Visits only start once the landlord has agreed, so nobody travels to a home that may not be available. */
export const EXIT_INSPECTABLE_STATUSES = ["landlord_approved", "active"] as const satisfies readonly ExitStatus[];
export const EXIT_ENQUIRY_STATUSES_OPEN = ["pending_landlord_approval", "landlord_approved", "active"] as const satisfies readonly ExitStatus[];

const within = (list: readonly ExitStatus[], s: ExitStatus) => list.includes(s);
export const isPublicStatus = (s: ExitStatus) => within(EXIT_PUBLIC_STATUSES, s);
export const isApprovedStatus = (s: ExitStatus) => within(EXIT_APPROVED_STATUSES, s);
export const isInspectable = (s: ExitStatus) => within(EXIT_INSPECTABLE_STATUSES, s);
export const acceptsEnquiries = (s: ExitStatus) => within(EXIT_ENQUIRY_STATUSES_OPEN, s);

/* ============================== Approval ============================== */

export const APPROVAL_STATUSES = ["pending", "approved", "rejected", "superseded", "expired", "revoked"] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];
export const APPROVAL_TTL_DAYS = 14;

/**
 * What the public may be told about landlord approval.
 *  - confirmed : approved by the landlord on a Homebase tenancy, or by a person whose ID Homebase checked
 *  - unconfirmed: someone with the approval link approved, but Homebase has not confirmed who they are
 */
export const APPROVAL_LEVELS = ["none", "pending", "unconfirmed", "confirmed", "declined"] as const;
export type ApprovalLevel = (typeof APPROVAL_LEVELS)[number];
export const APPROVAL_LABELS: Record<ApprovalLevel, { label: string; help: string }> = {
  none: { label: "Approval not requested", help: "The landlord has not been asked yet." },
  pending: { label: "Landlord approval pending", help: "The landlord has been asked but has not agreed yet. This home may not become available. Don't pay anyone." },
  unconfirmed: { label: "Approved, landlord not verified", help: "Someone acting as the landlord approved this through our secure link, but Homebase has not confirmed who they are. Ask to meet the landlord before you agree to anything." },
  confirmed: { label: "Landlord approved", help: "The landlord approved this listing. This is not a check of who owns the property, and the landlord still chooses the next tenant." },
  declined: { label: "Landlord declined", help: "The landlord did not approve this listing." },
};

/* ============================== Enquiries & inspections ============================== */

export const EXIT_ENQUIRY_STATUSES = ["new", "shortlisted", "approved", "declined", "withdrawn", "closed"] as const;
export type ExitEnquiryStatus = (typeof EXIT_ENQUIRY_STATUSES)[number];
export const EXIT_ENQUIRY_LABELS: Record<ExitEnquiryStatus, string> = {
  new: "New",
  shortlisted: "Recommended to landlord",
  approved: "Chosen by landlord",
  declined: "Not selected",
  withdrawn: "Withdrawn",
  closed: "Closed",
};

export const EXIT_INSPECTION_STATUSES = ["requested", "reschedule_proposed", "confirmed", "declined", "cancelled", "completed", "no_show"] as const;
export type ExitInspectionStatus = (typeof EXIT_INSPECTION_STATUSES)[number];
export const EXIT_INSPECTION_LABELS: Record<ExitInspectionStatus, string> = {
  requested: "Waiting for confirmation",
  reschedule_proposed: "New time suggested",
  confirmed: "Confirmed",
  declined: "Declined",
  cancelled: "Cancelled",
  completed: "Completed",
  no_show: "Missed",
};
export type InspectionParty = "host" | "seeker";
export const INSPECTION_TRANSITIONS: Record<ExitInspectionStatus, Partial<Record<ExitInspectionStatus, readonly InspectionParty[]>>> = {
  requested: { confirmed: ["host"], declined: ["host"], reschedule_proposed: ["host"], cancelled: ["seeker"] },
  reschedule_proposed: { confirmed: ["seeker"], cancelled: ["seeker", "host"], reschedule_proposed: ["host"] },
  confirmed: { cancelled: ["seeker", "host"], reschedule_proposed: ["host"], completed: ["host"], no_show: ["host"] },
  declined: {},
  cancelled: {},
  completed: {},
  no_show: {},
};
export const INSPECTION_ACTIVE: readonly ExitInspectionStatus[] = ["requested", "reschedule_proposed", "confirmed"];

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
export interface AvailabilityWindow {
  day: number;
  from: string;
  to: string;
}

/** Weekday and HH:MM of an instant in Lagos (UTC+1, no daylight saving). */
export function lagosClock(at: Date): { day: number; time: string } {
  const d = new Date(at.getTime() + 3600_000);
  return { day: d.getUTCDay(), time: d.toISOString().slice(11, 16) };
}

/** With no windows listed, any time may be requested. */
export function withinAvailability(at: Date, windows: AvailabilityWindow[]): boolean {
  if (!windows.length) return true;
  const { day, time } = lagosClock(at);
  return windows.some((w) => w.day === day && time >= w.from && time <= w.to);
}

/* ============================== Pricing ============================== */

export const AGENCY_FEE_PARTIES = ["none", "owner", "third_party"] as const;
export type AgencyFeeParty = (typeof AGENCY_FEE_PARTIES)[number];

export interface ExitPricing {
  rentKobo: number;
  rentPeriod: "annual" | "monthly";
  agencyFeeKobo: number;
  agreementFeeKobo: number;
  legalFeeKobo: number;
  cautionFeeKobo: number;
  serviceChargeKobo: number;
  otherCharges: { label: string; amountKobo: number }[];
  /** Who receives any agency fee. "none" counts only when the owner confirmed it. */
  agencyFeeParty: AgencyFeeParty;
  noAgencyFeeConfirmed: boolean;
  thirdPartyName?: string | null;
}

/** Everything paid before moving in, using the same maths as the rest of Homebase. */
export function exitCostBreakdown(p: ExitPricing): { lines: CostLine[]; totalKobo: number } {
  return moveInBreakdown({
    rentPeriod: p.rentPeriod,
    rentKobo: p.rentKobo,
    upfrontMonths: 1,
    cautionDepositKobo: p.cautionFeeKobo,
    serviceChargeAnnualKobo: p.serviceChargeKobo,
    agencyFeeKobo: p.agencyFeeKobo,
    legalFeeKobo: 0,
    otherCharges: [
      ...(p.agreementFeeKobo ? [{ label: "Agreement fee", amountKobo: p.agreementFeeKobo, recurrence: "once" as const }] : []),
      ...(p.legalFeeKobo ? [{ label: "Legal / administrative fee", amountKobo: p.legalFeeKobo, recurrence: "once" as const }] : []),
      ...p.otherCharges.map((c) => ({ ...c, recurrence: "once" as const })),
    ],
  });
}

export const exitAnnualRentKobo = (p: Pick<ExitPricing, "rentKobo" | "rentPeriod">) => (p.rentPeriod === "annual" ? p.rentKobo : p.rentKobo * 12);

/** "No agency fee" appears only when the fee is zero AND the owner confirmed nobody charges one. */
export const isAgencyFree = (p: Pick<ExitPricing, "agencyFeeKobo" | "agencyFeeParty" | "noAgencyFeeConfirmed">) =>
  p.agencyFeeKobo === 0 && p.agencyFeeParty === "none" && p.noAgencyFeeConfirmed;

/** The three separate statements a renter needs: Homebase, the person listing, and anyone else. */
export function feeStatements(p: Pick<ExitPricing, "agencyFeeKobo" | "agencyFeeParty" | "noAgencyFeeConfirmed" | "thirdPartyName">): { who: string; text: string; charged: boolean | null }[] {
  return [
    { who: "Homebase", text: "Homebase charges you nothing for this listing.", charged: false },
    p.agencyFeeParty === "owner" && p.agencyFeeKobo > 0
      ? { who: "Listing owner", text: "The person listing this home charges a fee, shown in the breakdown.", charged: true }
      : p.noAgencyFeeConfirmed
        ? { who: "Listing owner", text: "The person listing this home confirmed they charge no fee.", charged: false }
        : { who: "Listing owner", text: "Not confirmed. Ask before you agree to anything.", charged: null },
    p.agencyFeeParty === "third_party" && p.agencyFeeKobo > 0
      ? { who: "Third party", text: `${p.thirdPartyName ?? "An authorised third party"} charges the agency fee in the breakdown.`, charged: true }
      : p.noAgencyFeeConfirmed
        ? { who: "Third party", text: "No agent or other third-party fee was declared.", charged: false }
        : { who: "Third party", text: "Not confirmed.", charged: null },
  ];
}

/* ============================== Rooms ============================== */

export const EXIT_ROOM_TYPES = ["private_room", "ensuite_room", "shared_room"] as const;
export const EXIT_ROOM_LABELS: Record<(typeof EXIT_ROOM_TYPES)[number], string> = { private_room: "Private room", ensuite_room: "En-suite room", shared_room: "Shared room" };
export const SHARED_SPACES = ["Kitchen", "Living room", "Bathroom", "Toilet", "Balcony", "Laundry area", "Store", "Parking"] as const;

/** Preferences are about how people live together, never about who they are. */
export const ROOMMATE_PREFERENCES = [
  "Non-smoker",
  "No pets",
  "Pets welcome",
  "Quiet evenings",
  "Works or studies from home",
  "Out during the day",
  "Keeps shared spaces clean",
  "Few overnight guests",
  "Splits bills monthly",
  "Student friendly",
] as const;

const PROTECTED =
  "yoruba|igbo|ibo|hausa|fulani|ijaw|edo|tiv|christians?|muslims?|pagans?|tribe|tribes|tribal|religion|religious|ethnic|ethnicity|race|nationality|foreigners?|disabled|disability|pregnant|single mothers?|divorced|unmarried|hiv";
const EXCLUSION = new RegExp(`\\b(?:no|not|only|strictly|must be|prefer(?:red|ably)?|except|without)\\b[^.!?\\n]{0,40}\\b(?:${PROTECTED})\\b|\\b(?:${PROTECTED})\\b[^.!?\\n]{0,24}\\b(?:only|preferred|strictly|not allowed|need not apply)\\b`, "i");

/** Finds wording that chooses people by ethnicity, religion, disability or family status. */
export function discriminatoryWording(text: string | null | undefined): string | null {
  return text ? (EXCLUSION.exec(text)?.[0] ?? null) : null;
}

/** Asking for money outside an agreed process is the most common rental scam. */
const PAYMENT_PRESSURE = /\b(?:pay(?:ment)?|transfer|deposit|send)\b[^.!?\n]{0,40}\b(?:to me|my account|before (?:inspection|viewing)|to (?:secure|hold|reserve))\b|\b\d{10}\b/i;
export const asksForPayment = (text: string | null | undefined) => Boolean(text && PAYMENT_PRESSURE.test(text));

/* ============================== Limits & media ============================== */

export const EXIT_MIN_PHOTOS = 3;
export const EXIT_MAX_PHOTOS = 20;
export const EXIT_MAX_VIDEOS = 3;
/** How long a listing stays up past its vacancy date (or publication) before it must be renewed. */
export const EXIT_LIFETIME_DAYS = 45;
export const EXIT_MAX_OPEN_LISTINGS = 3;

export function exitExpiry(availableFrom: Date, now: Date): Date {
  return new Date(Math.max(availableFrom.getTime(), now.getTime()) + EXIT_LIFETIME_DAYS * 86400_000);
}

/** Whole days until a home is free, from Lagos's calendar date. 0 or less = available now. */
export function daysUntil(availableFrom: Date | string, today: Date): number {
  return Math.round((new Date(availableFrom).getTime() - today.getTime()) / 86400_000);
}
export function vacancyLabel(availableFrom: Date | string, today: Date): string {
  const d = daysUntil(availableFrom, today);
  if (d <= 0) return "Available now";
  if (d === 1) return "Free tomorrow";
  if (d < 14) return `Free in ${d} days`;
  if (d < 60) return `Free in ${Math.round(d / 7)} weeks`;
  return `Free in ${Math.round(d / 30.4)} months`;
}
