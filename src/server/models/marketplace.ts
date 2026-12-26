import { Schema } from "mongoose";
import { NIGERIAN_STATES } from "@/lib/nigeria";
import { LISTING_CATEGORIES, LISTING_FACILITIES, PHOTO_TAGS, VERIFICATION_LEVELS, type ListingCheck } from "@/lib/marketplace";
import { defineModel, type ObjectId } from "./_shared";

const kobo = { type: Number, validate: { validator: (v: number | null) => v === null || Number.isSafeInteger(v), message: "Amount must be integer kobo" } };

/* ============================== Listings ============================== */

/**
 * Lifecycle. "expired" = not reconfirmed in time (the landlord can reconfirm); "suspended" = taken down by an
 * admin pending investigation; "removed" = deleted by the landlord or archived by an admin.
 */
export const LISTING_STATUSES = ["draft", "pending_review", "published", "paused", "let", "expired", "suspended", "rejected", "removed"] as const;
export type ListingStatus = (typeof LISTING_STATUSES)[number];

/** Derived from the individual checks (see deriveVerification). Identity alone never implies ownership. */
export const LISTING_VERIFICATION = VERIFICATION_LEVELS;
export type ListingVerification = (typeof LISTING_VERIFICATION)[number];

export interface IOtherCharge {
  label: string;
  amountKobo: number;
  recurrence: "once" | "annual" | "monthly";
}

export const CHECK_METHODS = ["phone", "whatsapp", "in_person", "email", "documents", "site_visit"] as const;
export interface IListingCheckRecord {
  at: Date;
  by: ObjectId;
  method: (typeof CHECK_METHODS)[number];
  note?: string | null;
}

export const LISTING_SOURCES = ["landlord", "admin_entry", "bulk_import", "partner_import"] as const;
export type ListingSourceChannel = (typeof LISTING_SOURCES)[number];

export interface IListing {
  _id: ObjectId;
  landlordId: ObjectId;
  listingType: "direct_landlord" | "authorised_representative";
  representative?: { relationship: "agent" | "caretaker" | "property_manager" | "family_member"; ownerName?: string | null } | null;
  /** Optional link to the landlord's own property/unit records (rental management stays separate). */
  propertyId?: ObjectId | null;
  unitId?: ObjectId | null;
  title: string;
  description: string;
  category: (typeof LISTING_CATEGORIES)[number];
  address: {
    state: (typeof NIGERIAN_STATES)[number];
    city: string;
    lga: string;
    neighbourhood: string;
    /** Street address: revealed only to seekers with a confirmed inspection. */
    line1?: string | null;
  };
  /** Approximate map point (GeoJSON). Public pages round it to ~100 m. */
  location?: { type: "Point"; coordinates: [number, number] } | null;
  commuteZoneId?: ObjectId | null;
  institutionIds: ObjectId[];
  bedrooms: number;
  bathrooms: number;
  /** null = not provided (shown as "not stated"). */
  toilets?: number | null;
  furnishing: "unfurnished" | "semi_furnished" | "furnished";
  accommodation: "private" | "shared";
  facilities: (typeof LISTING_FACILITIES)[number][];
  pricing: {
    rentPeriod: "annual" | "quarterly" | "monthly" | "nightly";
    rentKobo: number;
    negotiable?: boolean;
    /** For monthly/quarterly listings: periods of rent required up front. */
    upfrontMonths: number;
    cautionDepositKobo: number;
    serviceChargeAnnualKobo: number;
    electricityMonthlyKobo?: number | null;
    waterMonthlyKobo?: number | null;
    agencyFeeKobo: number;
    legalFeeKobo: number;
    otherCharges: IOtherCharge[];
  };
  /** Denormalised for fast search/sort; maintained by the listing service. */
  annualRentKobo: number;
  moveInTotalKobo: number;
  utilitiesMonthlyKobo?: number | null;
  noAgencyFee: boolean;
  utilitiesInfo: {
    electricity?: "prepaid_meter" | "postpaid_meter" | "shared_meter" | "estate_supply" | "none" | null;
    electricityBand?: "A" | "B" | "C" | "D" | "E" | null;
    water?: "borehole" | "public_mains" | "well" | "water_vendor" | "none" | null;
    roadAccess?: "tarred" | "untarred" | "seasonal" | null;
    notes?: string | null;
  };
  availableFrom: Date;
  imageAssetIds: ObjectId[];
  imageCaptions: string[];
  /** What each photo shows (parallel to imageAssetIds). */
  imageTags: string[];
  floorPlanAssetIds: ObjectId[];
  videoUrl?: string | null;
  tourUrl?: string | null;
  status: ListingStatus;
  verification: ListingVerification;
  /** Each check Homebase staff completed, with who and when. */
  checks?: Partial<Record<ListingCheck, IListingCheckRecord | null>> | null;
  flags: string[];
  /** How this listing reached Homebase. */
  source?: { channel: ListingSourceChannel; enteredBy?: ObjectId | null; importBatchId?: ObjectId | null; note?: string | null; imageRefs?: string[] } | null;
  /** Price and availability last confirmed by the landlord (or by Homebase with the landlord). */
  lastConfirmedAt?: Date | null;
  lastConfirmedBy?: "landlord" | "homebase" | null;
  /** Normalised address + type key for duplicate detection; null without a street address. */
  fingerprint?: string | null;
  featuredUntil?: Date | null;
  moderation: { submittedAt?: Date | null; reviewedAt?: Date | null; reviewedBy?: ObjectId | null; note?: string | null };
  /** Landlord attestation that the breakdown lists every charge a tenant pays to move in. */
  chargesAttestedAt?: Date | null;
  stats: { views: number; saves: number; enquiries: number; applications: number; viewings: number };
  publishedAt?: Date | null;
  letAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const checkSchema = new Schema<IListingCheckRecord>(
  {
    at: { type: Date, required: true },
    by: { type: Schema.Types.ObjectId, ref: "User", required: true },
    method: { type: String, enum: CHECK_METHODS, required: true },
    note: { type: String, default: null, maxlength: 1000 },
  },
  { _id: false },
);

const listingSchema = new Schema<IListing>(
  {
    landlordId: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    listingType: { type: String, enum: ["direct_landlord", "authorised_representative"], required: true },
    representative: {
      relationship: { type: String, enum: ["agent", "caretaker", "property_manager", "family_member"] },
      ownerName: { type: String, default: null, maxlength: 120 },
    },
    propertyId: { type: Schema.Types.ObjectId, ref: "Property", default: null },
    unitId: { type: Schema.Types.ObjectId, ref: "Unit", default: null },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, required: true, maxlength: 5000 },
    category: { type: String, enum: LISTING_CATEGORIES, required: true },
    address: {
      state: { type: String, enum: NIGERIAN_STATES, required: true },
      city: { type: String, required: true, trim: true, maxlength: 80 },
      lga: { type: String, required: true, trim: true, maxlength: 80 },
      neighbourhood: { type: String, required: true, trim: true, maxlength: 80 },
      line1: { type: String, default: null, maxlength: 200 },
    },
    location: {
      type: { type: String, enum: ["Point"] },
      coordinates: { type: [Number] },
    },
    commuteZoneId: { type: Schema.Types.ObjectId, ref: "CommuteZone", default: null },
    institutionIds: [{ type: Schema.Types.ObjectId, ref: "Institution" }],
    bedrooms: { type: Number, min: 0, max: 20, default: 1 },
    bathrooms: { type: Number, min: 0, max: 20, default: 1 },
    toilets: { type: Number, min: 0, max: 30, default: null },
    furnishing: { type: String, enum: ["unfurnished", "semi_furnished", "furnished"], default: "unfurnished" },
    accommodation: { type: String, enum: ["private", "shared"], default: "private" },
    facilities: { type: [String], enum: LISTING_FACILITIES, default: [] },
    pricing: {
      rentPeriod: { type: String, enum: ["annual", "quarterly", "monthly", "nightly"], required: true },
      rentKobo: { ...kobo, required: true, min: 1 },
      negotiable: { type: Boolean, default: false },
      upfrontMonths: { type: Number, min: 1, max: 24, default: 1 },
      cautionDepositKobo: { ...kobo, min: 0, default: 0 },
      serviceChargeAnnualKobo: { ...kobo, min: 0, default: 0 },
      electricityMonthlyKobo: { ...kobo, min: 0, default: null },
      waterMonthlyKobo: { ...kobo, min: 0, default: null },
      agencyFeeKobo: { ...kobo, min: 0, default: 0 },
      legalFeeKobo: { ...kobo, min: 0, default: 0 },
      otherCharges: {
        type: [
          {
            _id: false,
            label: { type: String, required: true, maxlength: 60 },
            amountKobo: { ...kobo, required: true, min: 1 },
            recurrence: { type: String, enum: ["once", "annual", "monthly"], required: true },
          },
        ],
        default: [],
        validate: (v: unknown[]) => v.length <= 10,
      },
    },
    annualRentKobo: { ...kobo, required: true },
    moveInTotalKobo: { ...kobo, required: true },
    utilitiesMonthlyKobo: { ...kobo, default: null },
    noAgencyFee: { type: Boolean, default: false },
    utilitiesInfo: {
      electricity: { type: String, enum: ["prepaid_meter", "postpaid_meter", "shared_meter", "estate_supply", "none", null], default: null },
      electricityBand: { type: String, enum: ["A", "B", "C", "D", "E", null], default: null },
      water: { type: String, enum: ["borehole", "public_mains", "well", "water_vendor", "none", null], default: null },
      roadAccess: { type: String, enum: ["tarred", "untarred", "seasonal", null], default: null },
      notes: { type: String, default: null, maxlength: 500 },
    },
    availableFrom: { type: Date, required: true },
    imageAssetIds: { type: [{ type: Schema.Types.ObjectId, ref: "Asset" }], validate: (v: unknown[]) => v.length <= 30 },
    imageCaptions: { type: [String], default: [] },
    imageTags: { type: [String], enum: PHOTO_TAGS, default: [] },
    floorPlanAssetIds: [{ type: Schema.Types.ObjectId, ref: "Asset" }],
    videoUrl: { type: String, default: null, maxlength: 300 },
    tourUrl: { type: String, default: null, maxlength: 300 },
    status: { type: String, enum: LISTING_STATUSES, default: "draft" },
    verification: { type: String, enum: LISTING_VERIFICATION, default: "unverified" },
    checks: {
      contact: { type: checkSchema, default: null },
      ownership: { type: checkSchema, default: null },
      inspection: { type: checkSchema, default: null },
    },
    flags: { type: [String], default: [] },
    source: {
      channel: { type: String, enum: LISTING_SOURCES, default: "landlord" },
      enteredBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
      importBatchId: { type: Schema.Types.ObjectId, ref: "ListingImportBatch", default: null },
      note: { type: String, default: null, maxlength: 1000 },
      imageRefs: { type: [String], default: [] },
    },
    lastConfirmedAt: { type: Date, default: null },
    lastConfirmedBy: { type: String, enum: ["landlord", "homebase", null], default: null },
    fingerprint: { type: String, default: null },
    featuredUntil: { type: Date, default: null },
    moderation: {
      submittedAt: { type: Date, default: null },
      reviewedAt: { type: Date, default: null },
      reviewedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
      note: { type: String, default: null, maxlength: 1000 },
    },
    chargesAttestedAt: { type: Date, default: null },
    stats: {
      views: { type: Number, default: 0 },
      saves: { type: Number, default: 0 },
      enquiries: { type: Number, default: 0 },
      applications: { type: Number, default: 0 },
      viewings: { type: Number, default: 0 },
    },
    publishedAt: { type: Date, default: null },
    letAt: { type: Date, default: null },
  },
  { timestamps: true },
);
listingSchema.index({ status: 1, publishedAt: -1 });
listingSchema.index({ status: 1, "address.state": 1, "address.city": 1, annualRentKobo: 1 });
listingSchema.index({ status: 1, category: 1, annualRentKobo: 1 });
listingSchema.index({ status: 1, institutionIds: 1 });
listingSchema.index({ status: 1, commuteZoneId: 1 });
listingSchema.index({ landlordId: 1, status: 1, updatedAt: -1 });
listingSchema.index({ location: "2dsphere" }, { sparse: true });
listingSchema.index({ status: 1, "address.lga": 1, annualRentKobo: 1 });
listingSchema.index({ status: 1, updatedAt: -1 });
listingSchema.index({ status: 1, lastConfirmedAt: 1 });
listingSchema.index({ status: 1, featuredUntil: -1 });
listingSchema.index({ fingerprint: 1 }, { partialFilterExpression: { fingerprint: { $type: "string" } } });
listingSchema.index(
  { title: "text", description: "text", "address.neighbourhood": "text", "address.city": "text", "address.lga": "text" },
  { weights: { title: 5, "address.neighbourhood": 4, "address.city": 3, "address.lga": 3, description: 1 }, name: "listing_text" },
);
export const Listing = defineModel<IListing>("Listing", listingSchema);

/** One row per viewer per listing per day: counts unique daily views and powers "recently viewed". */
export interface IListingView {
  _id: ObjectId;
  listingId: ObjectId;
  viewerKey: string;
  userId?: ObjectId | null;
  day: string;
  viewedAt: Date;
}
const listingViewSchema = new Schema<IListingView>({
  listingId: { type: Schema.Types.ObjectId, ref: "Listing", required: true },
  viewerKey: { type: String, required: true },
  userId: { type: Schema.Types.ObjectId, ref: "User", default: null },
  day: { type: String, required: true },
  viewedAt: { type: Date, required: true },
});
listingViewSchema.index({ listingId: 1, viewerKey: 1, day: 1 }, { unique: true });
listingViewSchema.index({ userId: 1, viewedAt: -1 });
listingViewSchema.index({ viewedAt: 1 }, { expireAfterSeconds: 180 * 86400 });
export const ListingView = defineModel<IListingView>("ListingView", listingViewSchema);

export interface ISavedListing {
  _id: ObjectId;
  userId: ObjectId;
  listingId: ObjectId;
  createdAt: Date;
}
const savedListingSchema = new Schema<ISavedListing>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    listingId: { type: Schema.Types.ObjectId, ref: "Listing", required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
savedListingSchema.index({ userId: 1, listingId: 1 }, { unique: true });
savedListingSchema.index({ userId: 1, createdAt: -1 });
export const SavedListing = defineModel<ISavedListing>("SavedListing", savedListingSchema);

export interface ISavedSearch {
  _id: ObjectId;
  userId: ObjectId;
  name: string;
  /** Validated search parameters (same shape as the search API). Never contains income. */
  query: Record<string, string>;
  alerts: boolean;
  lastCheckedAt: Date;
  createdAt: Date;
}
const savedSearchSchema = new Schema<ISavedSearch>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    name: { type: String, required: true, maxlength: 80 },
    query: { type: Schema.Types.Mixed, required: true },
    alerts: { type: Boolean, default: true },
    lastCheckedAt: { type: Date, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
savedSearchSchema.index({ userId: 1, createdAt: -1 });
savedSearchSchema.index({ alerts: 1, lastCheckedAt: 1 });
export const SavedSearch = defineModel<ISavedSearch>("SavedSearch", savedSearchSchema);

export const APPLICATION_STATUSES = ["submitted", "reviewing", "accepted", "declined", "withdrawn"] as const;
export interface IListingApplication {
  _id: ObjectId;
  listingId: ObjectId;
  landlordId: ObjectId;
  applicantId: ObjectId;
  message: string;
  moveInDate: Date;
  occupants: number;
  occupation?: string | null;
  status: (typeof APPLICATION_STATUSES)[number];
  active: boolean;
  decisionNote?: string | null;
  decidedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
const applicationSchema = new Schema<IListingApplication>(
  {
    listingId: { type: Schema.Types.ObjectId, ref: "Listing", required: true, immutable: true },
    landlordId: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    applicantId: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    message: { type: String, required: true, maxlength: 2000 },
    moveInDate: { type: Date, required: true },
    occupants: { type: Number, min: 1, max: 20, default: 1 },
    occupation: { type: String, default: null, maxlength: 120 },
    status: { type: String, enum: APPLICATION_STATUSES, default: "submitted" },
    active: { type: Boolean, default: true },
    decisionNote: { type: String, default: null, maxlength: 1000 },
    decidedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
applicationSchema.index({ listingId: 1, applicantId: 1 }, { unique: true, partialFilterExpression: { active: true }, name: "one_active_application" });
applicationSchema.index({ landlordId: 1, status: 1, createdAt: -1 });
applicationSchema.index({ applicantId: 1, createdAt: -1 });
export const ListingApplication = defineModel<IListingApplication>("ListingApplication", applicationSchema);

/* ============================== Inspections (viewings) ============================== */
// Named "viewing" internally to avoid clashing with move-in/move-out Inspection records.

export interface IViewingSlot {
  _id: ObjectId;
  listingId: ObjectId;
  landlordId: ObjectId;
  startsAt: Date;
  durationMinutes: number;
  status: "open" | "cancelled";
  createdAt: Date;
}
const viewingSlotSchema = new Schema<IViewingSlot>(
  {
    listingId: { type: Schema.Types.ObjectId, ref: "Listing", required: true, immutable: true },
    landlordId: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    startsAt: { type: Date, required: true },
    durationMinutes: { type: Number, min: 10, max: 240, default: 30 },
    status: { type: String, enum: ["open", "cancelled"], default: "open" },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
viewingSlotSchema.index({ listingId: 1, startsAt: 1 }, { unique: true, partialFilterExpression: { status: "open" }, name: "slot_time_unique" });
viewingSlotSchema.index({ landlordId: 1, startsAt: 1 });
export const ViewingSlot = defineModel<IViewingSlot>("ViewingSlot", viewingSlotSchema);

export const VIEWING_STATUSES = ["requested", "confirmed", "declined", "cancelled", "completed", "no_show"] as const;
export type ViewingStatus = (typeof VIEWING_STATUSES)[number];
export interface IViewingBooking {
  _id: ObjectId;
  slotId: ObjectId;
  listingId: ObjectId;
  landlordId: ObjectId;
  seekerId: ObjectId;
  startsAt: Date;
  status: ViewingStatus;
  /** true while requested/confirmed: enforces one booking per slot and per seeker per listing. */
  active: boolean;
  note?: string | null;
  cancelledBy?: "seeker" | "landlord" | null;
  reason?: string | null;
  outcome?: string | null;
  rescheduledFromId?: ObjectId | null;
  history: { status: ViewingStatus; at: Date; by?: ObjectId | null; note?: string | null }[];
  createdAt: Date;
  updatedAt: Date;
}
const viewingBookingSchema = new Schema<IViewingBooking>(
  {
    slotId: { type: Schema.Types.ObjectId, ref: "ViewingSlot", required: true, immutable: true },
    listingId: { type: Schema.Types.ObjectId, ref: "Listing", required: true, immutable: true },
    landlordId: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    seekerId: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    startsAt: { type: Date, required: true },
    status: { type: String, enum: VIEWING_STATUSES, default: "requested" },
    active: { type: Boolean, default: true },
    note: { type: String, default: null, maxlength: 1000 },
    cancelledBy: { type: String, enum: ["seeker", "landlord", null], default: null },
    reason: { type: String, default: null, maxlength: 500 },
    outcome: { type: String, default: null, maxlength: 1000 },
    rescheduledFromId: { type: Schema.Types.ObjectId, default: null },
    history: [
      {
        _id: false,
        status: { type: String, enum: VIEWING_STATUSES, required: true },
        at: { type: Date, required: true },
        by: { type: Schema.Types.ObjectId, default: null },
        note: { type: String, default: null, maxlength: 500 },
      },
    ],
  },
  { timestamps: true },
);
viewingBookingSchema.index({ slotId: 1 }, { unique: true, partialFilterExpression: { active: true }, name: "one_active_booking_per_slot" });
viewingBookingSchema.index({ listingId: 1, seekerId: 1 }, { unique: true, partialFilterExpression: { active: true }, name: "one_active_booking_per_seeker" });
viewingBookingSchema.index({ landlordId: 1, startsAt: 1 });
viewingBookingSchema.index({ seekerId: 1, startsAt: -1 });
viewingBookingSchema.index({ status: 1, startsAt: 1 });
export const ViewingBooking = defineModel<IViewingBooking>("ViewingBooking", viewingBookingSchema);

/* ============================== Trust & safety ============================== */

export const VERIFICATION_TYPES = ["identity", "ownership", "authority", "address", "tenancy"] as const;
export type VerificationType = (typeof VERIFICATION_TYPES)[number];
export interface IVerificationRequest {
  _id: ObjectId;
  userId: ObjectId;
  type: VerificationType;
  listingId?: ObjectId | null;
  /** ExitConnect: proof of tenancy (from the tenant) or of ownership/authority (from the landlord). */
  exitListingId?: ObjectId | null;
  status: "pending" | "approved" | "rejected" | "more_info";
  documentAssetIds: ObjectId[];
  note?: string | null;
  decisionNote?: string | null;
  reviewedBy?: ObjectId | null;
  reviewedAt?: Date | null;
  /** Documents are deleted after this date (retention); the decision record stays. */
  purgeDocumentsAfter?: Date | null;
  documentsPurgedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
const verificationSchema = new Schema<IVerificationRequest>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    type: { type: String, enum: VERIFICATION_TYPES, required: true, immutable: true },
    listingId: { type: Schema.Types.ObjectId, ref: "Listing", default: null, immutable: true },
    exitListingId: { type: Schema.Types.ObjectId, ref: "ExitListing", default: null, immutable: true },
    status: { type: String, enum: ["pending", "approved", "rejected", "more_info"], default: "pending" },
    documentAssetIds: [{ type: Schema.Types.ObjectId, ref: "Asset" }],
    note: { type: String, default: null, maxlength: 1000 },
    decisionNote: { type: String, default: null, maxlength: 1000 },
    reviewedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date, default: null },
    purgeDocumentsAfter: { type: Date, default: null },
    documentsPurgedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
verificationSchema.index({ status: 1, createdAt: 1 });
verificationSchema.index({ userId: 1, createdAt: -1 });
verificationSchema.index({ listingId: 1 });
verificationSchema.index({ purgeDocumentsAfter: 1 }, { partialFilterExpression: { documentsPurgedAt: null } });
export const VerificationRequest = defineModel<IVerificationRequest>("VerificationRequest", verificationSchema);

export const REPORT_TARGETS = ["listing", "user", "message", "roommate_profile", "room_share", "viewing", "exit_listing"] as const;
export const REPORT_REASONS = [
  "scam", "impersonation", "duplicate", "misleading_price", "undisclosed_fees", "already_let", "unauthorised_subletting",
  "inappropriate", "harassment", "spam", "discrimination", "inspection_dispute", "other",
] as const;
export interface IReport {
  _id: ObjectId;
  reporterId: ObjectId;
  targetType: (typeof REPORT_TARGETS)[number];
  targetId: ObjectId;
  /** Owner of the reported content, for suspicious-account detection. */
  subjectUserId?: ObjectId | null;
  reason: (typeof REPORT_REASONS)[number];
  details?: string | null;
  status: "open" | "investigating" | "actioned" | "dismissed";
  resolutionNote?: string | null;
  resolvedBy?: ObjectId | null;
  resolvedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
const reportSchema = new Schema<IReport>(
  {
    reporterId: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    targetType: { type: String, enum: REPORT_TARGETS, required: true, immutable: true },
    targetId: { type: Schema.Types.ObjectId, required: true, immutable: true },
    subjectUserId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    reason: { type: String, enum: REPORT_REASONS, required: true },
    details: { type: String, default: null, maxlength: 2000 },
    status: { type: String, enum: ["open", "investigating", "actioned", "dismissed"], default: "open" },
    resolutionNote: { type: String, default: null, maxlength: 1000 },
    resolvedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
reportSchema.index({ status: 1, createdAt: 1 });
reportSchema.index({ targetType: 1, targetId: 1 });
reportSchema.index({ subjectUserId: 1, status: 1 });
// A user can report the same thing once while it's unresolved.
reportSchema.index({ reporterId: 1, targetType: 1, targetId: 1 }, { unique: true, partialFilterExpression: { status: "open" }, name: "one_open_report" });
export const Report = defineModel<IReport>("Report", reportSchema);

export interface IBlock {
  _id: ObjectId;
  blockerId: ObjectId;
  blockedId: ObjectId;
  createdAt: Date;
}
const blockSchema = new Schema<IBlock>(
  {
    blockerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    blockedId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
blockSchema.index({ blockerId: 1, blockedId: 1 }, { unique: true });
blockSchema.index({ blockedId: 1 });
export const Block = defineModel<IBlock>("Block", blockSchema);

/* ============================== Students, roommates, room sharing ============================== */

export interface IInstitution {
  _id: ObjectId;
  slug: string;
  name: string;
  shortName: string;
  city: string;
  state: string;
  /** Approximate main-campus point, used for "distance to campus". */
  location: { type: "Point"; coordinates: [number, number] };
  campuses: string[];
}
const institutionSchema = new Schema<IInstitution>({
  slug: { type: String, required: true },
  name: { type: String, required: true },
  shortName: { type: String, required: true },
  city: { type: String, required: true },
  state: { type: String, required: true },
  location: { type: { type: String, enum: ["Point"], required: true }, coordinates: { type: [Number], required: true } },
  campuses: { type: [String], default: [] },
});
institutionSchema.index({ slug: 1 }, { unique: true });
institutionSchema.index({ location: "2dsphere" });
export const Institution = defineModel<IInstitution>("Institution", institutionSchema);

export const LIFESTYLE_KEYS = ["cleanliness", "smoking", "pets", "sleep", "guests", "noise", "cooking"] as const;

export interface IRoommateProfile {
  _id: ObjectId;
  userId: ObjectId;
  displayName: string;
  /** Shown in roommate discovery only when true. */
  discoverable: boolean;
  /** Which optional fields other members can see. */
  visibleFields: { institution: boolean; occupation: boolean; budget: boolean; bio: boolean };
  occupation: "student" | "professional" | "other";
  institutionId?: ObjectId | null;
  campus?: string | null;
  preferredAreas: string[];
  commuteZoneIds: ObjectId[];
  budgetMinMonthlyKobo: number;
  budgetMaxMonthlyKobo: number;
  preferredCategories: string[];
  arrangement: "own_room" | "shared_room" | "any";
  moveInDate: Date;
  lookingForRoommate: boolean;
  lifestyle: {
    cleanliness: 1 | 2 | 3 | 4 | 5;
    smoking: "never" | "outside_only" | "yes";
    pets: "no_pets" | "okay_with_pets" | "have_pets";
    sleep: "early" | "flexible" | "late";
    guests: "rarely" | "sometimes" | "often";
    noise: "quiet" | "moderate" | "lively";
    cooking: "rarely" | "sometimes" | "daily";
  };
  sharedFacilities: string[];
  bio?: string | null;
  createdAt: Date;
  updatedAt: Date;
}
const roommateProfileSchema = new Schema<IRoommateProfile>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    displayName: { type: String, required: true, maxlength: 40 },
    discoverable: { type: Boolean, default: false },
    visibleFields: {
      institution: { type: Boolean, default: true },
      occupation: { type: Boolean, default: true },
      budget: { type: Boolean, default: true },
      bio: { type: Boolean, default: true },
    },
    occupation: { type: String, enum: ["student", "professional", "other"], required: true },
    institutionId: { type: Schema.Types.ObjectId, ref: "Institution", default: null },
    campus: { type: String, default: null, maxlength: 80 },
    preferredAreas: { type: [String], default: [], validate: (v: unknown[]) => v.length <= 10 },
    commuteZoneIds: [{ type: Schema.Types.ObjectId, ref: "CommuteZone" }],
    budgetMinMonthlyKobo: { ...kobo, required: true, min: 0 },
    budgetMaxMonthlyKobo: { ...kobo, required: true, min: 0 },
    preferredCategories: { type: [String], enum: LISTING_CATEGORIES, default: [] },
    arrangement: { type: String, enum: ["own_room", "shared_room", "any"], default: "own_room" },
    moveInDate: { type: Date, required: true },
    lookingForRoommate: { type: Boolean, default: true },
    lifestyle: {
      cleanliness: { type: Number, min: 1, max: 5, default: 3 },
      smoking: { type: String, enum: ["never", "outside_only", "yes"], default: "never" },
      pets: { type: String, enum: ["no_pets", "okay_with_pets", "have_pets"], default: "no_pets" },
      sleep: { type: String, enum: ["early", "flexible", "late"], default: "flexible" },
      guests: { type: String, enum: ["rarely", "sometimes", "often"], default: "sometimes" },
      noise: { type: String, enum: ["quiet", "moderate", "lively"], default: "moderate" },
      cooking: { type: String, enum: ["rarely", "sometimes", "daily"], default: "sometimes" },
    },
    sharedFacilities: { type: [String], default: [] },
    bio: { type: String, default: null, maxlength: 600 },
  },
  { timestamps: true, collection: "roommate_profiles" },
);
roommateProfileSchema.index({ userId: 1 }, { unique: true });
roommateProfileSchema.index({ discoverable: 1, lookingForRoommate: 1, moveInDate: 1 });
roommateProfileSchema.index({ institutionId: 1, discoverable: 1 });
export const RoommateProfile = defineModel<IRoommateProfile>("RoommateProfile", roommateProfileSchema);

/** Like = interested (private to the liker). Request = asks to connect; chat opens on acceptance. */
export interface IRoommateConnection {
  _id: ObjectId;
  fromUserId: ObjectId;
  toUserId: ObjectId;
  kind: "like" | "request";
  status: "pending" | "accepted" | "declined" | "cancelled";
  message?: string | null;
  respondedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
const roommateConnectionSchema = new Schema<IRoommateConnection>(
  {
    fromUserId: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    toUserId: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    kind: { type: String, enum: ["like", "request"], required: true, immutable: true },
    status: { type: String, enum: ["pending", "accepted", "declined", "cancelled"], default: "pending" },
    message: { type: String, default: null, maxlength: 500 },
    respondedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: "roommate_matches" },
);
roommateConnectionSchema.index({ fromUserId: 1, toUserId: 1, kind: 1 }, { unique: true });
roommateConnectionSchema.index({ toUserId: 1, kind: 1, status: 1 });
export const RoommateConnection = defineModel<IRoommateConnection>("RoommateConnection", roommateConnectionSchema);

export interface IHousingGroup {
  _id: ObjectId;
  name: string;
  ownerId: ObjectId;
  memberIds: ObjectId[];
  invitedIds: ObjectId[];
  savedListingIds: ObjectId[];
  status: "active" | "closed";
  createdAt: Date;
  updatedAt: Date;
}
const housingGroupSchema = new Schema<IHousingGroup>(
  {
    name: { type: String, required: true, maxlength: 60 },
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    memberIds: { type: [{ type: Schema.Types.ObjectId, ref: "User" }], validate: (v: unknown[]) => v.length <= 8 },
    invitedIds: [{ type: Schema.Types.ObjectId, ref: "User" }],
    savedListingIds: [{ type: Schema.Types.ObjectId, ref: "Listing" }],
    status: { type: String, enum: ["active", "closed"], default: "active" },
  },
  { timestamps: true },
);
housingGroupSchema.index({ memberIds: 1, status: 1 });
housingGroupSchema.index({ invitedIds: 1, status: 1 });
export const HousingGroup = defineModel<IHousingGroup>("HousingGroup", housingGroupSchema);

export interface IRoomShareListing {
  _id: ObjectId;
  ownerId: ObjectId;
  title: string;
  description: string;
  roomType: "private_room" | "shared_room" | "ensuite_room";
  contributionKobo: number;
  contributionPeriod: "monthly" | "annual";
  address: { state: (typeof NIGERIAN_STATES)[number]; city: string; lga: string; neighbourhood: string };
  commuteZoneId?: ObjectId | null;
  institutionId?: ObjectId | null;
  sharedFacilities: string[];
  houseRules: string[];
  availableFrom: Date;
  imageAssetIds: ObjectId[];
  preferences?: string | null;
  /** The lister confirms the landlord authorised sharing or the lease allows it. */
  authorisation: "landlord_authorised" | "lease_permits";
  authorisedAt: Date;
  status: "published" | "paused" | "filled" | "removed";
  flags: string[];
  stats: { views: number; applications: number };
  createdAt: Date;
  updatedAt: Date;
}
const roomShareSchema = new Schema<IRoomShareListing>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    title: { type: String, required: true, maxlength: 120 },
    description: { type: String, required: true, maxlength: 3000 },
    roomType: { type: String, enum: ["private_room", "shared_room", "ensuite_room"], required: true },
    contributionKobo: { ...kobo, required: true, min: 1 },
    contributionPeriod: { type: String, enum: ["monthly", "annual"], required: true },
    address: {
      state: { type: String, enum: NIGERIAN_STATES, required: true },
      city: { type: String, required: true, maxlength: 80 },
      lga: { type: String, required: true, maxlength: 80 },
      neighbourhood: { type: String, required: true, maxlength: 80 },
    },
    commuteZoneId: { type: Schema.Types.ObjectId, ref: "CommuteZone", default: null },
    institutionId: { type: Schema.Types.ObjectId, ref: "Institution", default: null },
    sharedFacilities: { type: [String], default: [] },
    houseRules: { type: [String], default: [], validate: (v: unknown[]) => v.length <= 15 },
    availableFrom: { type: Date, required: true },
    imageAssetIds: { type: [{ type: Schema.Types.ObjectId, ref: "Asset" }], validate: (v: unknown[]) => v.length <= 12 },
    preferences: { type: String, default: null, maxlength: 600 },
    authorisation: { type: String, enum: ["landlord_authorised", "lease_permits"], required: true },
    authorisedAt: { type: Date, required: true },
    status: { type: String, enum: ["published", "paused", "filled", "removed"], default: "published" },
    flags: { type: [String], default: [] },
    stats: { views: { type: Number, default: 0 }, applications: { type: Number, default: 0 } },
  },
  { timestamps: true },
);
roomShareSchema.index({ status: 1, createdAt: -1 });
roomShareSchema.index({ status: 1, "address.city": 1, contributionKobo: 1 });
roomShareSchema.index({ ownerId: 1, status: 1 });
roomShareSchema.index({ institutionId: 1, status: 1 });
export const RoomShareListing = defineModel<IRoomShareListing>("RoomShareListing", roomShareSchema);

export interface IRoomShareApplication {
  _id: ObjectId;
  roomShareId: ObjectId;
  ownerId: ObjectId;
  applicantId: ObjectId;
  message: string;
  status: "submitted" | "accepted" | "declined" | "withdrawn";
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}
const roomShareApplicationSchema = new Schema<IRoomShareApplication>(
  {
    roomShareId: { type: Schema.Types.ObjectId, ref: "RoomShareListing", required: true, immutable: true },
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    applicantId: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    message: { type: String, required: true, maxlength: 1000 },
    status: { type: String, enum: ["submitted", "accepted", "declined", "withdrawn"], default: "submitted" },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
roomShareApplicationSchema.index({ roomShareId: 1, applicantId: 1 }, { unique: true, partialFilterExpression: { active: true }, name: "one_active_room_application" });
roomShareApplicationSchema.index({ ownerId: 1, status: 1 });
roomShareApplicationSchema.index({ applicantId: 1, createdAt: -1 });
export const RoomShareApplication = defineModel<IRoomShareApplication>("RoomShareApplication", roomShareApplicationSchema);

/* ============================== Neighbourhood ============================== */

/** Cached OpenStreetMap places near a rounded point (shared across listings in the same block). */
export interface INeighbourhoodCache {
  _id: ObjectId;
  key: string;
  places: { name: string; category: string; lat: number; lng: number; distanceM: number }[];
  fetchedAt: Date;
}
const neighbourhoodCacheSchema = new Schema<INeighbourhoodCache>({
  key: { type: String, required: true },
  places: { type: Schema.Types.Mixed, default: [] },
  fetchedAt: { type: Date, required: true },
});
neighbourhoodCacheSchema.index({ key: 1 }, { unique: true });
neighbourhoodCacheSchema.index({ fetchedAt: 1 }, { expireAfterSeconds: 30 * 86400 });
export const NeighbourhoodCache = defineModel<INeighbourhoodCache>("NeighbourhoodCache", neighbourhoodCacheSchema);

/** Community notes about an area: always labelled as unverified community reports. */
export interface ICommunityNote {
  _id: ObjectId;
  authorId: ObjectId;
  city: string;
  neighbourhood: string;
  topic: "electricity" | "water" | "roads" | "security" | "flooding" | "transport" | "other";
  body: string;
  status: "visible" | "hidden";
  createdAt: Date;
}
const communityNoteSchema = new Schema<ICommunityNote>(
  {
    authorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    city: { type: String, required: true, maxlength: 80 },
    neighbourhood: { type: String, required: true, maxlength: 80 },
    topic: { type: String, enum: ["electricity", "water", "roads", "security", "flooding", "transport", "other"], required: true },
    body: { type: String, required: true, maxlength: 500 },
    status: { type: String, enum: ["visible", "hidden"], default: "visible" },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
communityNoteSchema.index({ city: 1, neighbourhood: 1, status: 1, createdAt: -1 });
communityNoteSchema.index({ authorId: 1, city: 1, neighbourhood: 1, topic: 1 }, { unique: true });
export const CommunityNote = defineModel<ICommunityNote>("CommunityNote", communityNoteSchema);


/* ============================== Locations ============================== */

/** Neighbourhoods admins can add, rename, move between LGAs, reorder and hide. */
export interface INeighbourhood {
  _id: ObjectId;
  state: string;
  lga: string;
  name: string;
  slug: string;
  active: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
}
const neighbourhoodSchema = new Schema<INeighbourhood>(
  {
    state: { type: String, required: true, default: "Lagos" },
    lga: { type: String, required: true, maxlength: 80 },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    slug: { type: String, required: true, maxlength: 100 },
    active: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 100 },
  },
  { timestamps: true },
);
neighbourhoodSchema.index({ state: 1, lga: 1, slug: 1 }, { unique: true });
neighbourhoodSchema.index({ state: 1, active: 1, lga: 1, sortOrder: 1, name: 1 });
export const Neighbourhood = defineModel<INeighbourhood>("Neighbourhood", neighbourhoodSchema);

/* ============================== Bulk import ============================== */

export interface IListingImportBatch {
  _id: ObjectId;
  createdBy: ObjectId;
  channel: "bulk_import" | "partner_import";
  fileName: string;
  sha256: string;
  rowCount: number;
  createdCount: number;
  errorCount: number;
  listingIds: ObjectId[];
  rowErrors: { row: number; messages: string[] }[];
  createdAt: Date;
}
const importBatchSchema = new Schema<IListingImportBatch>(
  {
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    channel: { type: String, enum: ["bulk_import", "partner_import"], required: true },
    fileName: { type: String, required: true, maxlength: 200 },
    sha256: { type: String, required: true },
    rowCount: { type: Number, required: true },
    createdCount: { type: Number, required: true },
    errorCount: { type: Number, required: true },
    listingIds: [{ type: Schema.Types.ObjectId, ref: "Listing" }],
    rowErrors: { type: [{ _id: false, row: Number, messages: [String] }], default: [] },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
importBatchSchema.index({ createdBy: 1, createdAt: -1 });
export const ListingImportBatch = defineModel<IListingImportBatch>("ListingImportBatch", importBatchSchema);
