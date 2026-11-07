import mongoose from "mongoose";
import type { Actor } from "@/server/auth/actor";
import { CommuteFare, CommuteZone, User } from "@/server/models";
import { uploadAsset } from "@/server/services/assets";
import { createListing, listingInput, submitListing, type ListingInput } from "@/server/services/listings";
import { moderateListing } from "@/server/services/trust";
import { iso, makeUser } from "./factories";

export const PNG = (seed = 1) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, seed)]);

export async function makeAdmin(permissions: string[] = ["users", "moderation", "verification", "commute_data", "analytics"]): Promise<Actor> {
  const a = await makeUser("admin");
  await User.updateOne({ _id: a.userId }, { $set: { adminPermissions: permissions } });
  return { ...a, permissions };
}

let flatNo = 0;
/** Each call gets its own flat number so the duplicate-property check treats them as different homes. */
export function listingData(over: Partial<ListingInput> & { rent?: number } = {}): ListingInput {
  flatNo++;
  const { rent, ...rest } = over;
  return listingInput.parse({
    listingType: "direct_landlord",
    title: "Bright 2-bedroom flat in Yaba",
    description: "Spacious two-bedroom flat with prepaid meter, borehole and secure compound close to the tech cluster.",
    category: "two_bedroom",
    address: { state: "Lagos", city: "Lagos", lga: "Lagos Mainland", neighbourhood: "Yaba", line1: `12 Secret Street, Flat ${flatNo}` },
    bedrooms: 2,
    bathrooms: 2,
    furnishing: "unfurnished",
    accommodation: "private",
    facilities: ["prepaid_meter", "borehole"],
    pricing: { rentPeriod: "annual", rentNaira: rent ?? 2_400_000, cautionDepositNaira: 200_000, serviceChargeAnnualNaira: 120_000, electricityMonthlyNaira: 20_000, waterMonthlyNaira: 5_000 },
    availableFrom: iso(0),
    ...rest,
  } as unknown);
}

/** Creates, photographs, submits and (via an admin) approves a listing. */
export async function publishedListing(landlord: Actor, over: Partial<ListingInput> & { rent?: number } = {}, seed = 1) {
  const l = await createListing(landlord, listingData(over));
  for (let i = 0; i < 3; i++) await uploadAsset(landlord, { kind: "listing_image", listingId: l._id.toString(), fileName: `p${i}.png`, body: PNG(seed * 10 + i) });
  await submitListing(landlord, l._id.toString());
  const admin = await makeAdmin(["moderation"]);
  await moderateListing(admin, l._id.toString(), { action: "approve" });
  return l._id.toString();
}

export async function makeZones() {
  const mk = (name: string, lat: number, lng: number) => CommuteZone.create({ name, city: "Lagos", state: "Lagos", centroidLat: lat, centroidLng: lng, zoneType: "mixed", electricityDefaultMonthlyNaira: 25000, waterDefaultMonthlyNaira: 5000 });
  const [yaba, vi, ajah, ikorodu] = await Promise.all([mk("Yaba", 6.51, 3.37), mk("Victoria Island", 6.43, 3.42), mk("Ajah", 6.47, 3.57), mk("Ikorodu", 6.61, 3.5)]);
  return { yaba: yaba!, vi: vi!, ajah: ajah!, ikorodu: ikorodu! };
}

export async function fare(origin: mongoose.Types.ObjectId, dest: mongoose.Types.ObjectId, typical: number, minutes: number, mode: "mixed" | "brt" | "danfo" | "keke" | "ride_hailing" = "mixed", ageDays = 10) {
  return CommuteFare.create({
    originZoneId: origin,
    destinationZoneId: dest,
    mode,
    fareMinNaira: Math.round(typical * 0.8),
    fareTypicalNaira: typical,
    fareMaxNaira: Math.round(typical * 1.5),
    durationMinMinutes: minutes - 10,
    durationTypicalMinutes: minutes,
    durationMaxMinutes: minutes + 30,
    peakMultiplier: 1.2,
    dataSource: "manual_estimate",
    lastVerifiedAt: new Date(Date.now() - ageDays * 86400_000),
  });
}
