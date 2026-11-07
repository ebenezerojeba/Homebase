/** Shared marketplace vocabulary (safe for client and server). */
export const LISTING_CATEGORIES = [
  "self_contained",
  "single_room",
  "mini_flat",
  "one_bedroom",
  "two_bedroom",
  "three_bedroom",
  "four_bedroom",
  "duplex",
  "detached_house",
  "semi_detached_house",
  "terraced_house",
  "boys_quarters",
  "shared_apartment",
  "student_hostel",
  "short_let",
  "co_living",
  "commercial",
] as const;
export type ListingCategory = (typeof LISTING_CATEGORIES)[number];

export const CATEGORY_LABELS: Record<ListingCategory, string> = {
  self_contained: "Self-contained",
  single_room: "Single room",
  mini_flat: "Mini flat",
  one_bedroom: "1-bedroom apartment",
  two_bedroom: "2-bedroom apartment",
  three_bedroom: "3-bedroom apartment",
  four_bedroom: "4-bedroom apartment",
  duplex: "Duplex",
  detached_house: "Detached house",
  semi_detached_house: "Semi-detached house",
  terraced_house: "Terraced house",
  boys_quarters: "Boys' quarters",
  shared_apartment: "Shared apartment",
  student_hostel: "Student accommodation",
  short_let: "Short-let",
  co_living: "Co-living",
  commercial: "Commercial property",
};

/**
 * What each category implies about the record. `bedrooms` fixes the bedroom count for categories whose
 * name states it (a "2-bedroom apartment" must have 2 bedrooms); `residential: false` hides bedroom inputs.
 */
export const CATEGORY_PROFILE: Record<ListingCategory, { bedrooms?: number; residential: boolean; shared?: boolean; student?: boolean }> = {
  self_contained: { bedrooms: 1, residential: true },
  single_room: { bedrooms: 1, residential: true },
  mini_flat: { bedrooms: 1, residential: true },
  one_bedroom: { bedrooms: 1, residential: true },
  two_bedroom: { bedrooms: 2, residential: true },
  three_bedroom: { bedrooms: 3, residential: true },
  four_bedroom: { bedrooms: 4, residential: true },
  duplex: { residential: true },
  detached_house: { residential: true },
  semi_detached_house: { residential: true },
  terraced_house: { residential: true },
  boys_quarters: { residential: true },
  shared_apartment: { residential: true, shared: true },
  student_hostel: { residential: true, student: true },
  short_let: { residential: true },
  co_living: { residential: true, shared: true },
  commercial: { bedrooms: 0, residential: false },
};

/** Returns an error message when the bedroom count contradicts the category, else null. */
export function categoryBedroomProblem(category: ListingCategory, bedrooms: number): string | null {
  const want = CATEGORY_PROFILE[category]?.bedrooms;
  if (want == null || want === bedrooms) return null;
  return want === 0 ? "Commercial properties don't have bedrooms; set bedrooms to 0" : `A ${CATEGORY_LABELS[category].toLowerCase()} has ${want} bedroom${want === 1 ? "" : "s"}`;
}

export const LISTING_FACILITIES = [
  "prepaid_meter", "borehole", "running_water", "generator", "inverter_solar", "security", "gated_estate", "cctv",
  "parking", "wardrobe", "kitchen_cabinets", "air_conditioning", "wifi", "pop_ceiling", "tiled_floors", "ensuite",
  "balcony", "waste_disposal", "laundry", "study_area", "gym", "swimming_pool", "elevator", "water_heater",
  "power_24h", "dedicated_transformer", "water_treatment", "playground", "pet_friendly",
] as const;
export type ListingFacility = (typeof LISTING_FACILITIES)[number];

export const FACILITY_LABELS: Record<ListingFacility, string> = {
  power_24h: "24-hour electricity",
  prepaid_meter: "Prepaid meter",
  dedicated_transformer: "Dedicated transformer",
  generator: "Generator",
  inverter_solar: "Solar / inverter",
  borehole: "Borehole",
  running_water: "Running water",
  water_treatment: "Water treatment",
  water_heater: "Water heater",
  security: "Security personnel",
  gated_estate: "Gated estate",
  cctv: "CCTV",
  parking: "Parking space",
  wardrobe: "Wardrobes",
  kitchen_cabinets: "Fitted kitchen",
  air_conditioning: "Air conditioning",
  wifi: "Internet available",
  pop_ceiling: "POP ceiling",
  tiled_floors: "Tiled floors",
  ensuite: "En-suite bathrooms",
  balcony: "Balcony",
  waste_disposal: "Waste disposal",
  laundry: "Laundry",
  study_area: "Study area",
  gym: "Gym",
  swimming_pool: "Swimming pool",
  elevator: "Elevator",
  playground: "Children's playground",
  pet_friendly: "Pet-friendly",
};

/** Amenity groups for pickers and the detail page. Every facility appears in exactly one group. */
export const FACILITY_GROUPS: { title: string; items: ListingFacility[] }[] = [
  { title: "Power", items: ["power_24h", "prepaid_meter", "dedicated_transformer", "generator", "inverter_solar"] },
  { title: "Water", items: ["borehole", "running_water", "water_treatment", "water_heater"] },
  { title: "Security", items: ["security", "gated_estate", "cctv"] },
  { title: "Inside the home", items: ["kitchen_cabinets", "wardrobe", "air_conditioning", "ensuite", "balcony", "pop_ceiling", "tiled_floors", "study_area", "wifi"] },
  { title: "Building and estate", items: ["parking", "elevator", "waste_disposal", "laundry", "playground", "gym", "swimming_pool", "pet_friendly"] },
];

const clean = (s: string) => s.trim().toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ");

/** Accepts a facility key or its label (case-insensitive), for imports. */
export function facilityFromText(s: string): ListingFacility | null {
  const t = clean(s);
  if (!t) return null;
  if ((LISTING_FACILITIES as readonly string[]).includes(t)) return t as ListingFacility;
  const aliases: Record<string, ListingFacility> = {
    "24 hour electricity": "power_24h", "24/7 power": "power_24h", "24 hours light": "power_24h", "24hrs power": "power_24h",
    transformer: "dedicated_transformer", solar: "inverter_solar", inverter: "inverter_solar", security: "security", "security guard": "security",
    parking: "parking", "fitted kitchen": "kitchen_cabinets", "kitchen cabinets": "kitchen_cabinets", wardrobe: "wardrobe", ac: "air_conditioning",
    "a/c": "air_conditioning", internet: "wifi", "wi-fi": "wifi", wifi: "wifi", "en-suite": "ensuite", ensuite: "ensuite", pool: "swimming_pool",
    lift: "elevator", playground: "playground", "pet friendly": "pet_friendly", "pets allowed": "pet_friendly", pop: "pop_ceiling",
  };
  return LISTING_FACILITIES.find((f) => FACILITY_LABELS[f].toLowerCase() === t) ?? aliases[t] ?? null;
}

/** Accepts a category key or label, plus common Lagos phrasings, for imports. */
export function categoryFromText(s: string): ListingCategory | null {
  const t = clean(s);
  if ((LISTING_CATEGORIES as readonly string[]).includes(t)) return t as ListingCategory;
  const hit = LISTING_CATEGORIES.find((c) => CATEGORY_LABELS[c].toLowerCase() === t);
  if (hit) return hit;
  const aliases: Record<string, ListingCategory> = {
    "self contain": "self_contained", "self-contain": "self_contained", selfcon: "self_contained", "self contained": "self_contained",
    "mini-flat": "mini_flat", "room and parlour": "mini_flat", "1 bedroom": "one_bedroom", "1-bedroom": "one_bedroom", "2 bedroom": "two_bedroom",
    "2-bedroom": "two_bedroom", "3 bedroom": "three_bedroom", "3-bedroom": "three_bedroom", "4 bedroom": "four_bedroom", "4-bedroom": "four_bedroom",
    bq: "boys_quarters", "boys quarters": "boys_quarters", "boys' quarter": "boys_quarters", hostel: "student_hostel", "student hostel": "student_hostel",
    "semi detached": "semi_detached_house", "semi-detached": "semi_detached_house", detached: "detached_house", terrace: "terraced_house", terraced: "terraced_house",
    shop: "commercial", office: "commercial", "office space": "commercial", commercial: "commercial", "shared flat": "shared_apartment", "single room": "single_room",
  };
  return aliases[t] ?? null;
}

/** What a photo shows. Stored alongside each listing photo; "other" when the uploader didn't say. */
export const PHOTO_TAGS = ["exterior", "living_room", "bedroom", "kitchen", "bathroom", "compound", "interior", "other"] as const;
export type PhotoTag = (typeof PHOTO_TAGS)[number];
export const PHOTO_TAG_LABELS: Record<PhotoTag, string> = {
  exterior: "Exterior",
  living_room: "Living room",
  bedroom: "Bedroom",
  kitchen: "Kitchen",
  bathroom: "Bathroom",
  compound: "Compound",
  interior: "Other interior",
  other: "Other",
};

/* ---------------- Verification ---------------- */

/** Independent checks Homebase staff can record against a listing. */
export const LISTING_CHECKS = ["contact", "ownership", "inspection"] as const;
export type ListingCheck = (typeof LISTING_CHECKS)[number];
export const CHECK_LABELS: Record<ListingCheck, { title: string; done: string; notDone: string }> = {
  contact: { title: "Landlord contact", done: "Homebase spoke to the landlord or representative and confirmed they're letting this property.", notDone: "Homebase hasn't confirmed contact with the landlord yet." },
  ownership: { title: "Ownership or authority evidence", done: "Homebase reviewed documents showing the right to let this property. The documents stay private.", notDone: "Homebase hasn't reviewed ownership or authority documents yet." },
  inspection: { title: "Physical inspection", done: "Someone from Homebase visited the property and checked it matches the listing.", notDone: "Nobody from Homebase has visited this property yet." },
};

export const VERIFICATION_LEVELS = ["unverified", "pending", "contact_verified", "documents_reviewed", "inspected", "property_verified"] as const;
export type VerificationLevel = (typeof VERIFICATION_LEVELS)[number];

export const VERIFICATION_LABELS: Record<VerificationLevel, { label: string; description: string }> = {
  unverified: { label: "Not yet checked", description: "Homebase hasn't checked this listing yet. Inspect in person and confirm ownership before paying anything." },
  pending: { label: "Checks in progress", description: "Documents have been submitted and are waiting for review." },
  contact_verified: { label: "Landlord contact confirmed", description: "Homebase confirmed contact with the landlord. Ownership and the property itself haven't been checked yet." },
  documents_reviewed: { label: "Ownership evidence reviewed", description: "Homebase reviewed documents showing the right to let this property. See below for the other checks." },
  inspected: { label: "Property inspected", description: "Someone from Homebase visited the property. See below for the other checks." },
  property_verified: { label: "Verified", description: "Homebase confirmed contact with the landlord, reviewed ownership or authority documents and inspected the property." },
};

/** Levels that earn a badge on listing cards. */
export const BADGE_LEVELS: readonly string[] = ["documents_reviewed", "inspected", "property_verified"];

/**
 * The single level shown on cards, derived from the individual checks. "Verified" requires all three.
 * `pending` only when no check is done and a request is waiting.
 */
export function deriveVerification(checks: Partial<Record<ListingCheck, { at?: Date | string | null } | null>> | null | undefined, pendingRequest = false): VerificationLevel {
  const done = (k: ListingCheck) => Boolean(checks?.[k]?.at);
  if (done("contact") && done("ownership") && done("inspection")) return "property_verified";
  if (done("inspection")) return "inspected";
  if (done("ownership")) return "documents_reviewed";
  if (done("contact")) return "contact_verified";
  return pendingRequest ? "pending" : "unverified";
}

/* ---------------- Freshness and duplicates ---------------- */

/** Landlords reconfirm price and availability this often; listings expire from search after it. */
export const CONFIRM_EVERY_DAYS = 14;
export const CONFIRM_REMINDER_DAYS = 10;

export function confirmationAge(lastConfirmedAt: Date | string | null | undefined, now = new Date()): { days: number | null; stale: boolean; label: string } {
  if (!lastConfirmedAt) return { days: null, stale: true, label: "Availability not confirmed yet" };
  const days = Math.max(0, Math.floor((now.getTime() - new Date(lastConfirmedAt).getTime()) / 86400_000));
  const label = days === 0 ? "Availability confirmed today" : days === 1 ? "Availability confirmed yesterday" : `Availability confirmed ${days} days ago`;
  return { days, stale: days >= CONFIRM_REMINDER_DAYS, label };
}

/** Same property → same fingerprint (used to block repeat listings and flag copies across accounts). */
export function listingFingerprint(a: { lga: string; neighbourhood: string; line1?: string | null; category: string; bedrooms: number }): string | null {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/\b(no|number|street|st|road|rd|close|cl|avenue|ave|crescent|cres|drive|dr|way|lane|ln)\b\.?/g, "")
      .replace(/[^a-z0-9]/g, "");
  const street = norm(a.line1 ?? "");
  if (street.length < 4) return null; // without a street address two flats can't be told apart
  return [norm(a.lga), norm(a.neighbourhood), street, a.category, a.bedrooms].join("|");
}

export const REPORT_REASON_LABELS: Record<string, string> = {
  scam: "Scam or fraud",
  impersonation: "Impersonation",
  duplicate: "Duplicate listing",
  misleading_price: "Misleading price",
  undisclosed_fees: "Undisclosed fees",
  already_let: "Already let",
  unauthorised_subletting: "Unauthorised subletting",
  inappropriate: "Inappropriate content",
  harassment: "Harassment",
  spam: "Spam",
  discrimination: "Discrimination",
  inspection_dispute: "Inspection dispute",
  other: "Something else",
};

/** Accept only embeddable video hosts; returns an embed URL or null. */
export function videoEmbedUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return null;
    const host = u.hostname.replace(/^www\./, "");
    if (host === "youtube.com" || host === "m.youtube.com") {
      const id = u.searchParams.get("v") ?? (u.pathname.startsWith("/shorts/") ? u.pathname.split("/")[2] : null);
      return id && /^[\w-]{6,20}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
    }
    if (host === "youtu.be") {
      const id = u.pathname.slice(1);
      return /^[\w-]{6,20}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
    }
    if (host === "vimeo.com") {
      const id = u.pathname.split("/").filter(Boolean)[0];
      return id && /^\d+$/.test(id) ? `https://player.vimeo.com/video/${id}` : null;
    }
    return null;
  } catch {
    return null;
  }
}

/** 360° tour links are opened in a new tab (allow-listed hosts only). */
export const TOUR_HOSTS = ["my.matterport.com", "kuula.co", "momento360.com", "www.momento360.com", "tour.giraffe360.com", "roundme.com"];
export function safeTourUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && TOUR_HOSTS.includes(u.hostname) ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Great-circle distance in metres. */
export function haversineM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000;
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

export function formatDistance(m: number): string {
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`;
}
