/** Shared marketplace vocabulary (safe for client and server). */
export const LISTING_CATEGORIES = [
  "self_contained",
  "single_room",
  "mini_flat",
  "one_bedroom",
  "two_bedroom",
  "three_bedroom",
  "duplex",
  "shared_apartment",
  "student_hostel",
  "short_let",
  "co_living",
] as const;
export type ListingCategory = (typeof LISTING_CATEGORIES)[number];

export const CATEGORY_LABELS: Record<ListingCategory, string> = {
  self_contained: "Self-contained",
  single_room: "Single room",
  mini_flat: "Mini flat",
  one_bedroom: "1-bedroom apartment",
  two_bedroom: "2-bedroom apartment",
  three_bedroom: "3-bedroom apartment",
  duplex: "Duplex",
  shared_apartment: "Shared apartment",
  student_hostel: "Student hostel",
  short_let: "Short-let",
  co_living: "Co-living",
};

export const LISTING_FACILITIES = [
  "prepaid_meter", "borehole", "running_water", "generator", "inverter_solar", "security", "gated_estate", "cctv",
  "parking", "wardrobe", "kitchen_cabinets", "air_conditioning", "wifi", "pop_ceiling", "tiled_floors", "ensuite",
  "balcony", "waste_disposal", "laundry", "study_area", "gym", "swimming_pool", "elevator", "water_heater",
] as const;
export type ListingFacility = (typeof LISTING_FACILITIES)[number];

export const FACILITY_LABELS: Record<ListingFacility, string> = {
  prepaid_meter: "Prepaid meter",
  borehole: "Borehole",
  running_water: "Running water",
  generator: "Generator",
  inverter_solar: "Inverter / solar",
  security: "Security",
  gated_estate: "Gated estate",
  cctv: "CCTV",
  parking: "Parking",
  wardrobe: "Wardrobe",
  kitchen_cabinets: "Kitchen cabinets",
  air_conditioning: "Air conditioning",
  wifi: "Wi-Fi",
  pop_ceiling: "POP ceiling",
  tiled_floors: "Tiled floors",
  ensuite: "En-suite",
  balcony: "Balcony",
  waste_disposal: "Waste disposal",
  laundry: "Laundry",
  study_area: "Study area",
  gym: "Gym",
  swimming_pool: "Swimming pool",
  elevator: "Elevator",
  water_heater: "Water heater",
};

export const VERIFICATION_LABELS = {
  unverified: { label: "Unverified", description: "Homebase hasn't reviewed this listing's documents yet." },
  pending: { label: "Verification pending", description: "Documents have been submitted and are awaiting review." },
  documents_reviewed: { label: "Property documents reviewed", description: "Homebase reviewed documents showing the right to let this property. We did not visit it." },
  property_verified: { label: "Property verified", description: "Documents were reviewed and the property's address was checked by Homebase." },
} as const;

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
