import { Schema } from "mongoose";
import { defineModel, type ObjectId } from "./_shared";

/**
 * Commute + rent "true cost" data. Fares and durations are pre-computed estimates (no live traffic),
 * stored as ranges with a data source and verification date. Amounts here are whole naira, as specified.
 */
export const COMMUTE_MODES = ["brt", "danfo", "keke", "ride_hailing", "mixed"] as const;
export type CommuteMode = (typeof COMMUTE_MODES)[number];
export const FARE_DATA_SOURCES = ["field_survey", "partner", "crowdsource", "manual_estimate"] as const;

export interface ICommuteZone {
  _id: ObjectId;
  name: string;
  city: string;
  state: string;
  centroidLat: number;
  centroidLng: number;
  zoneType: "residential" | "commercial" | "mixed";
  /** Optional monthly utility defaults for listings that don't state their own (labelled as zone defaults). */
  electricityDefaultMonthlyNaira?: number | null;
  waterDefaultMonthlyNaira?: number | null;
  createdAt: Date;
}
const zoneSchema = new Schema<ICommuteZone>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    city: { type: String, required: true, maxlength: 80 },
    state: { type: String, required: true, maxlength: 40 },
    centroidLat: { type: Number, required: true, min: -90, max: 90 },
    centroidLng: { type: Number, required: true, min: -180, max: 180 },
    zoneType: { type: String, enum: ["residential", "commercial", "mixed"], required: true },
    electricityDefaultMonthlyNaira: { type: Number, default: null, min: 0 },
    waterDefaultMonthlyNaira: { type: Number, default: null, min: 0 },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: "commute_zones" },
);
zoneSchema.index({ city: 1, name: 1 }, { unique: true });
export const CommuteZone = defineModel<ICommuteZone>("CommuteZone", zoneSchema);

export interface ICommuteWorkplace {
  _id: ObjectId;
  name: string;
  zoneId: ObjectId;
  lat: number;
  lng: number;
  isCurated: boolean;
  promoted: boolean;
  createdAt: Date;
}
const workplaceSchema = new Schema<ICommuteWorkplace>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    zoneId: { type: Schema.Types.ObjectId, ref: "CommuteZone", required: true },
    lat: { type: Number, required: true, min: -90, max: 90 },
    lng: { type: Number, required: true, min: -180, max: 180 },
    isCurated: { type: Boolean, default: true },
    promoted: { type: Boolean, default: false },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: "commute_workplaces" },
);
workplaceSchema.index({ name: 1 }, { unique: true });
workplaceSchema.index({ zoneId: 1 });
export const CommuteWorkplace = defineModel<ICommuteWorkplace>("CommuteWorkplace", workplaceSchema);

export interface ICommuteFare {
  _id: ObjectId;
  originZoneId: ObjectId;
  destinationZoneId: ObjectId;
  mode: CommuteMode;
  fareMinNaira: number;
  fareMaxNaira: number;
  fareTypicalNaira: number;
  durationMinMinutes: number;
  durationMaxMinutes: number;
  durationTypicalMinutes: number;
  peakMultiplier: number;
  dataSource: (typeof FARE_DATA_SOURCES)[number];
  lastVerifiedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}
const fareSchema = new Schema<ICommuteFare>(
  {
    originZoneId: { type: Schema.Types.ObjectId, ref: "CommuteZone", required: true },
    destinationZoneId: { type: Schema.Types.ObjectId, ref: "CommuteZone", required: true },
    mode: { type: String, enum: COMMUTE_MODES, required: true },
    fareMinNaira: { type: Number, required: true, min: 0 },
    fareMaxNaira: { type: Number, required: true, min: 0 },
    fareTypicalNaira: { type: Number, required: true, min: 0 },
    durationMinMinutes: { type: Number, required: true, min: 0 },
    durationMaxMinutes: { type: Number, required: true, min: 0 },
    durationTypicalMinutes: { type: Number, required: true, min: 0 },
    peakMultiplier: { type: Number, required: true, min: 1, max: 5, default: 1 },
    dataSource: { type: String, enum: FARE_DATA_SOURCES, required: true },
    lastVerifiedAt: { type: Date, required: true },
  },
  { timestamps: true, collection: "commute_fare_matrix" },
);
fareSchema.index({ originZoneId: 1, destinationZoneId: 1 });
fareSchema.index({ originZoneId: 1, destinationZoneId: 1, mode: 1 }, { unique: true });
fareSchema.index({ lastVerifiedAt: 1 });
export const CommuteFare = defineModel<ICommuteFare>("CommuteFare", fareSchema);

/** Private to its owner: income never leaves the server except to this user's own profile endpoint. */
export interface IUserCommuteProfile {
  _id: ObjectId;
  userId: ObjectId;
  workplaceZoneId?: ObjectId | null;
  workplaceId?: ObjectId | null;
  customLat?: number | null;
  customLng?: number | null;
  workplaceLabel?: string | null;
  primaryMode: CommuteMode;
  monthlyIncomeNaira?: number | null;
  maxCommuteBudgetPct: number;
  maxCommuteMinutes?: number | null;
  createdAt: Date;
  updatedAt: Date;
}
const userCommuteSchema = new Schema<IUserCommuteProfile>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    workplaceZoneId: { type: Schema.Types.ObjectId, ref: "CommuteZone", default: null },
    workplaceId: { type: Schema.Types.ObjectId, ref: "CommuteWorkplace", default: null },
    customLat: { type: Number, default: null, min: -90, max: 90 },
    customLng: { type: Number, default: null, min: -180, max: 180 },
    workplaceLabel: { type: String, default: null, maxlength: 80 },
    primaryMode: { type: String, enum: COMMUTE_MODES, default: "mixed" },
    monthlyIncomeNaira: { type: Number, default: null, min: 0, select: false },
    maxCommuteBudgetPct: { type: Number, default: 40, min: 5, max: 100 },
    maxCommuteMinutes: { type: Number, default: null, min: 5, max: 300 },
  },
  { timestamps: true, collection: "user_commute_profiles" },
);
userCommuteSchema.index({ userId: 1 }, { unique: true });
export const UserCommuteProfile = defineModel<IUserCommuteProfile>("UserCommuteProfile", userCommuteSchema);

export interface IPropertyCommuteCache {
  _id: ObjectId;
  /** Marketplace listing id. */
  propertyId: ObjectId;
  workplaceZoneId: ObjectId;
  mode: CommuteMode;
  estimatedMonthlyCommuteMinNaira: number;
  estimatedMonthlyCommuteMaxNaira: number;
  estimatedMonthlyCommuteTypicalNaira: number;
  estimatedOneWayMinutes: number;
  fareId: ObjectId;
  /** rent/12 + utilities + typical commute, in kobo. Null for listings without a long-term rent (short-lets). */
  trueCostTypicalKobo?: number | null;
  calculatedAt: Date;
}
const cacheSchema = new Schema<IPropertyCommuteCache>(
  {
    propertyId: { type: Schema.Types.ObjectId, ref: "Listing", required: true },
    workplaceZoneId: { type: Schema.Types.ObjectId, ref: "CommuteZone", required: true },
    mode: { type: String, enum: COMMUTE_MODES, required: true },
    estimatedMonthlyCommuteMinNaira: { type: Number, required: true },
    estimatedMonthlyCommuteMaxNaira: { type: Number, required: true },
    estimatedMonthlyCommuteTypicalNaira: { type: Number, required: true },
    estimatedOneWayMinutes: { type: Number, required: true },
    fareId: { type: Schema.Types.ObjectId, ref: "CommuteFare", required: true },
    trueCostTypicalKobo: { type: Number, default: null },
    calculatedAt: { type: Date, required: true },
  },
  { collection: "property_commute_cache" },
);
cacheSchema.index({ propertyId: 1, workplaceZoneId: 1 }, { unique: true });
cacheSchema.index({ workplaceZoneId: 1, estimatedMonthlyCommuteTypicalNaira: 1 });
cacheSchema.index({ fareId: 1 });
// True-cost sorted search reads this index directly (no per-listing join).
cacheSchema.index({ workplaceZoneId: 1, trueCostTypicalKobo: 1, propertyId: 1 });
export const PropertyCommuteCache = defineModel<IPropertyCommuteCache>("PropertyCommuteCache", cacheSchema);

/** Aggregate demand counters per zone pair and day (no user data), for admin analytics. */
export interface ICommuteQueryStat {
  _id: ObjectId;
  originZoneId: ObjectId;
  destinationZoneId: ObjectId;
  day: string;
  count: number;
  missing: number;
}
const queryStatSchema = new Schema<ICommuteQueryStat>(
  {
    originZoneId: { type: Schema.Types.ObjectId, required: true },
    destinationZoneId: { type: Schema.Types.ObjectId, required: true },
    day: { type: String, required: true },
    count: { type: Number, default: 0 },
    missing: { type: Number, default: 0 },
  },
  { collection: "commute_query_stats" },
);
queryStatSchema.index({ originZoneId: 1, destinationZoneId: 1, day: 1 }, { unique: true });
queryStatSchema.index({ day: 1 });
export const CommuteQueryStat = defineModel<ICommuteQueryStat>("CommuteQueryStat", queryStatSchema);
