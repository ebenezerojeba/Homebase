import { Schema } from "mongoose";
import {
  AGENCY_FEE_PARTIES,
  APPROVAL_LEVELS,
  APPROVAL_STATUSES,
  EXIT_ENQUIRY_STATUSES,
  EXIT_INSPECTION_STATUSES,
  EXIT_LISTING_TYPES,
  EXIT_MAX_PHOTOS,
  EXIT_MAX_VIDEOS,
  EXIT_ROOM_TYPES,
  EXIT_STATUSES,
  type ApprovalLevel,
  type ApprovalStatus,
  type AvailabilityWindow,
  type ExitEnquiryStatus,
  type ExitInspectionStatus,
  type ExitListingType,
  type ExitPricing,
  type ExitStatus,
} from "@/lib/exit-connect";
import { LISTING_CATEGORIES, type ListingCategory } from "@/lib/marketplace";
import { NIGERIAN_STATES } from "@/lib/nigeria";
import { defineModel, type ObjectId } from "./_shared";

const kobo = { type: Number, default: 0, min: 0, validate: { validator: (v: number) => Number.isSafeInteger(v), message: "Amount must be integer kobo" } };

/**
 * A home or room an outgoing tenant is leaving. Landlords' own listings stay in `Listing`; this model
 * exists because a `Listing` always belongs to a landlord and these belong to a tenant until approved.
 */
export interface IExitListing {
  _id: ObjectId;
  ownerId: ObjectId;
  /** Set only when a landlord approves (or when the listing starts from a Homebase tenancy). */
  landlordId?: ObjectId | null;
  tenancyId?: ObjectId | null;
  propertyId?: ObjectId | null;
  type: ExitListingType;
  category: ListingCategory;
  title: string;
  description: string;
  /** line1 is private: shown to the owner, the landlord, admins and people with a confirmed inspection. */
  address: { state: (typeof NIGERIAN_STATES)[number]; lga: string; neighbourhood: string; line1?: string | null };
  bedrooms: number;
  bathrooms: number;
  furnishing: "unfurnished" | "semi_furnished" | "furnished";
  amenities: string[];
  neighbourhoodNotes?: string | null;
  pricing: ExitPricing;
  annualRentKobo: number;
  totalUpfrontKobo: number;
  noAgencyFee: boolean;
  moveOutDate: Date;
  availableFrom: Date;
  room?: {
    roomType: (typeof EXIT_ROOM_TYPES)[number];
    currentOccupants: number;
    maxOccupants: number;
    sharedSpaces: string[];
    houseRules: string[];
    preferences: string[];
  } | null;
  reasonForLeaving?: string | null;
  landlordInformed: boolean;
  imageAssetIds: ObjectId[];
  videoUrls: string[];
  inspectionWindows: AvailabilityWindow[];
  status: ExitStatus;
  approvalLevel: ApprovalLevel;
  approvedAt?: Date | null;
  /** Goes up whenever terms the landlord agrees to change, so an approval always matches what was seen. */
  termsVersion: number;
  /** Hidden from search by the owner without losing approval. */
  pausedAt?: Date | null;
  checks: {
    /** Proof that the owner really lives there. */
    tenancy?: { at: Date; method: "homebase_tenancy" | "documents" } | null;
    /** Documents linking the landlord to the property. Separate from identity and from approval. */
    ownership?: { at: Date; method: "documents" } | null;
  };
  fingerprint?: string | null;
  flags: string[];
  moderation?: { note?: string | null; at?: Date | null; by?: ObjectId | null } | null;
  reservedForId?: ObjectId | null;
  reservedAt?: Date | null;
  occupiedAt?: Date | null;
  /** The home went to someone who found it here and whom the landlord chose. */
  converted: boolean;
  firstPublishedAt?: Date | null;
  expiresAt: Date;
  expiryWarnedAt?: Date | null;
  stats: { views: number; enquiries: number; inspections: number };
  createdAt: Date;
  updatedAt: Date;
}

const exitListingSchema = new Schema<IExitListing>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    landlordId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    tenancyId: { type: Schema.Types.ObjectId, ref: "Tenancy", default: null, immutable: true },
    propertyId: { type: Schema.Types.ObjectId, ref: "Property", default: null, immutable: true },
    type: { type: String, enum: EXIT_LISTING_TYPES, required: true, immutable: true },
    category: { type: String, enum: LISTING_CATEGORIES, required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, required: true, maxlength: 5000 },
    address: {
      state: { type: String, enum: NIGERIAN_STATES, required: true },
      lga: { type: String, required: true, maxlength: 80 },
      neighbourhood: { type: String, required: true, maxlength: 80 },
      line1: { type: String, default: null, maxlength: 200 },
    },
    bedrooms: { type: Number, required: true, min: 0, max: 20 },
    bathrooms: { type: Number, required: true, min: 0, max: 20 },
    furnishing: { type: String, enum: ["unfurnished", "semi_furnished", "furnished"], default: "unfurnished" },
    amenities: { type: [String], default: [] },
    neighbourhoodNotes: { type: String, default: null, maxlength: 1500 },
    pricing: {
      rentKobo: { ...kobo, required: true, min: 1 },
      rentPeriod: { type: String, enum: ["annual", "monthly"], required: true },
      agencyFeeKobo: kobo,
      agreementFeeKobo: kobo,
      legalFeeKobo: kobo,
      cautionFeeKobo: kobo,
      serviceChargeKobo: kobo,
      otherCharges: { type: [{ _id: false, label: { type: String, required: true, maxlength: 60 }, amountKobo: { ...kobo, required: true } }], default: [] },
      agencyFeeParty: { type: String, enum: AGENCY_FEE_PARTIES, default: "none" },
      noAgencyFeeConfirmed: { type: Boolean, default: false },
      thirdPartyName: { type: String, default: null, maxlength: 120 },
    },
    annualRentKobo: { ...kobo, required: true },
    totalUpfrontKobo: { ...kobo, required: true },
    noAgencyFee: { type: Boolean, default: false },
    moveOutDate: { type: Date, required: true },
    availableFrom: { type: Date, required: true },
    room: {
      type: new Schema(
        {
          roomType: { type: String, enum: EXIT_ROOM_TYPES, required: true },
          currentOccupants: { type: Number, required: true, min: 1, max: 20 },
          maxOccupants: { type: Number, required: true, min: 1, max: 20 },
          sharedSpaces: { type: [String], default: [] },
          houseRules: { type: [String], default: [] },
          preferences: { type: [String], default: [] },
        },
        { _id: false },
      ),
      default: null,
    },
    reasonForLeaving: { type: String, default: null, maxlength: 500 },
    landlordInformed: { type: Boolean, default: false },
    imageAssetIds: { type: [{ type: Schema.Types.ObjectId, ref: "Asset" }], validate: (v: unknown[]) => v.length <= EXIT_MAX_PHOTOS },
    videoUrls: { type: [String], default: [], validate: (v: unknown[]) => v.length <= EXIT_MAX_VIDEOS },
    inspectionWindows: { type: [{ _id: false, day: { type: Number, min: 0, max: 6, required: true }, from: { type: String, required: true }, to: { type: String, required: true } }], default: [] },
    status: { type: String, enum: EXIT_STATUSES, default: "draft" },
    approvalLevel: { type: String, enum: APPROVAL_LEVELS, default: "none" },
    approvedAt: { type: Date, default: null },
    termsVersion: { type: Number, default: 1 },
    pausedAt: { type: Date, default: null },
    checks: {
      tenancy: { type: new Schema({ at: { type: Date, required: true }, method: { type: String, enum: ["homebase_tenancy", "documents"], required: true } }, { _id: false }), default: null },
      ownership: { type: new Schema({ at: { type: Date, required: true }, method: { type: String, enum: ["documents"], required: true } }, { _id: false }), default: null },
    },
    fingerprint: { type: String, default: null },
    flags: { type: [String], default: [] },
    moderation: {
      type: new Schema({ note: { type: String, default: null, maxlength: 1000 }, at: { type: Date, default: null }, by: { type: Schema.Types.ObjectId, ref: "User", default: null } }, { _id: false }),
      default: null,
    },
    reservedForId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    reservedAt: { type: Date, default: null },
    occupiedAt: { type: Date, default: null },
    converted: { type: Boolean, default: false },
    firstPublishedAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
    expiryWarnedAt: { type: Date, default: null },
    stats: { views: { type: Number, default: 0 }, enquiries: { type: Number, default: 0 }, inspections: { type: Number, default: 0 } },
  },
  { timestamps: true },
);
exitListingSchema.index({ status: 1, firstPublishedAt: -1 });
exitListingSchema.index({ status: 1, "address.lga": 1, annualRentKobo: 1 });
exitListingSchema.index({ status: 1, availableFrom: 1 });
exitListingSchema.index({ ownerId: 1, status: 1 });
exitListingSchema.index({ landlordId: 1, status: 1 });
exitListingSchema.index({ status: 1, expiresAt: 1 });
exitListingSchema.index({ fingerprint: 1 });
export const ExitListing = defineModel<IExitListing>("ExitListing", exitListingSchema);

/** One request to one landlord about one version of the terms. Only the token's hash is stored. */
export interface ILandlordApproval {
  _id: ObjectId;
  listingId: ObjectId;
  tenantId: ObjectId;
  /** Known from a Homebase tenancy or a matching account; otherwise set when the link is used. */
  landlordId?: ObjectId | null;
  landlordName: string;
  landlordEmail: string;
  landlordPhone?: string | null;
  tokenHash: string;
  /** Terms the landlord is being asked to agree to, frozen at request time. */
  termsVersion: number;
  terms: Record<string, unknown>;
  status: ApprovalStatus;
  expiresAt: Date;
  decidedAt?: Date | null;
  decidedBy?: ObjectId | null;
  capacity?: "owner" | "authorised_manager" | null;
  basis?: "homebase_tenancy" | "secure_link" | null;
  approverIdentityVerified?: boolean;
  note?: string | null;
  createdAt: Date;
  updatedAt: Date;
}
const approvalSchema = new Schema<ILandlordApproval>(
  {
    listingId: { type: Schema.Types.ObjectId, ref: "ExitListing", required: true, immutable: true },
    tenantId: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    landlordId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    landlordName: { type: String, required: true, trim: true, maxlength: 120 },
    landlordEmail: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    landlordPhone: { type: String, default: null, maxlength: 20 },
    tokenHash: { type: String, required: true, select: false },
    termsVersion: { type: Number, required: true, immutable: true },
    terms: { type: Schema.Types.Mixed, required: true, immutable: true },
    status: { type: String, enum: APPROVAL_STATUSES, default: "pending" },
    expiresAt: { type: Date, required: true },
    decidedAt: { type: Date, default: null },
    decidedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    capacity: { type: String, enum: ["owner", "authorised_manager", null], default: null },
    basis: { type: String, enum: ["homebase_tenancy", "secure_link", null], default: null },
    approverIdentityVerified: { type: Boolean, default: false },
    note: { type: String, default: null, maxlength: 1000 },
  },
  { timestamps: true },
);
approvalSchema.index({ tokenHash: 1 }, { unique: true });
approvalSchema.index({ listingId: 1 }, { unique: true, partialFilterExpression: { status: "pending" }, name: "one_pending_approval_per_listing" });
approvalSchema.index({ listingId: 1, createdAt: -1 });
approvalSchema.index({ landlordId: 1, status: 1, createdAt: -1 });
approvalSchema.index({ status: 1, expiresAt: 1 });
export const LandlordApproval = defineModel<ILandlordApproval>("LandlordApproval", approvalSchema);

/** One seeker's interest in one listing. The conversation itself lives in `Conversation`. */
export interface IExitEnquiry {
  _id: ObjectId;
  listingId: ObjectId;
  ownerId: ObjectId;
  seekerId: ObjectId;
  message: string;
  /** True = wants to be considered as the next tenant, not only asking a question. */
  interested: boolean;
  moveInDate?: Date | null;
  occupants?: number | null;
  status: ExitEnquiryStatus;
  active: boolean;
  conversationId?: ObjectId | null;
  decisionNote?: string | null;
  decidedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
const exitEnquirySchema = new Schema<IExitEnquiry>(
  {
    listingId: { type: Schema.Types.ObjectId, ref: "ExitListing", required: true, immutable: true },
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    seekerId: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    message: { type: String, required: true, maxlength: 1500 },
    interested: { type: Boolean, default: false },
    moveInDate: { type: Date, default: null },
    occupants: { type: Number, default: null, min: 1, max: 20 },
    status: { type: String, enum: EXIT_ENQUIRY_STATUSES, default: "new" },
    active: { type: Boolean, default: true },
    conversationId: { type: Schema.Types.ObjectId, ref: "Conversation", default: null },
    decisionNote: { type: String, default: null, maxlength: 1000 },
    decidedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
exitEnquirySchema.index({ listingId: 1, seekerId: 1 }, { unique: true, partialFilterExpression: { active: true }, name: "one_active_exit_enquiry" });
exitEnquirySchema.index({ listingId: 1, status: 1, createdAt: -1 });
exitEnquirySchema.index({ ownerId: 1, createdAt: -1 });
exitEnquirySchema.index({ seekerId: 1, createdAt: -1 });
export const ExitEnquiry = defineModel<IExitEnquiry>("ExitEnquiry", exitEnquirySchema);

/** A visit to an ExitConnect home. (The older `Inspection` model is the move-in/move-out condition report.) */
export interface IExitInspection {
  _id: ObjectId;
  listingId: ObjectId;
  hostId: ObjectId;
  seekerId: ObjectId;
  /** The time currently on the table; the agreed time once confirmed. */
  startsAt: Date;
  note?: string | null;
  status: ExitInspectionStatus;
  active: boolean;
  cancelledBy?: "host" | "seeker" | "system" | null;
  reason?: string | null;
  confirmedAt?: Date | null;
  remindedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
const exitInspectionSchema = new Schema<IExitInspection>(
  {
    listingId: { type: Schema.Types.ObjectId, ref: "ExitListing", required: true, immutable: true },
    hostId: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    seekerId: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    startsAt: { type: Date, required: true },
    note: { type: String, default: null, maxlength: 500 },
    status: { type: String, enum: EXIT_INSPECTION_STATUSES, default: "requested" },
    active: { type: Boolean, default: true },
    cancelledBy: { type: String, enum: ["host", "seeker", "system", null], default: null },
    reason: { type: String, default: null, maxlength: 500 },
    confirmedAt: { type: Date, default: null },
    remindedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
exitInspectionSchema.index({ listingId: 1, seekerId: 1 }, { unique: true, partialFilterExpression: { active: true }, name: "one_active_exit_inspection" });
// Two people can't be confirmed for the same home at the same time.
exitInspectionSchema.index({ listingId: 1, startsAt: 1 }, { unique: true, partialFilterExpression: { status: "confirmed" }, name: "one_confirmed_visit_per_time" });
exitInspectionSchema.index({ hostId: 1, startsAt: -1 });
exitInspectionSchema.index({ seekerId: 1, startsAt: -1 });
exitInspectionSchema.index({ status: 1, startsAt: 1 });
export const ExitInspection = defineModel<IExitInspection>("ExitInspection", exitInspectionSchema);
