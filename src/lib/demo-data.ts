/**
 * DEMONSTRATION RECORDS — FICTIONAL.
 *
 * Used only by the /demo pages for pitches. Nothing here is a real property, price or landlord. These
 * records never touch the database, are never imported by live search or listing code (a unit test
 * enforces this), carry "demo-" ids that can't collide with database ids, and every page that shows them
 * carries a DEMO label. Images are illustrations, not photographs.
 */
import type { ListingCard } from "@/server/services/listings";
import { moveInBreakdown, type PricingInput } from "./pricing";

export interface DemoListing {
  card: ListingCard;
  description: string;
  pricing: PricingInput & { negotiable?: boolean };
  checks: { check: "contact" | "ownership" | "inspection"; done: boolean }[];
  landlordLabel: string;
  images: { id: string; url: string; caption: string; tag: string }[];
}

const PALETTES = [
  ["#0f766e", "#99f6e4", "#f0fdfa"],
  ["#7c2d12", "#fdba74", "#fff7ed"],
  ["#1e3a8a", "#93c5fd", "#eff6ff"],
  ["#365314", "#bef264", "#f7fee7"],
  ["#581c87", "#d8b4fe", "#faf5ff"],
  ["#134e4a", "#5eead4", "#f0fdfa"],
] as const;

/** Flat illustration (clearly not a photo) with a DEMO watermark. */
function art(seed: number, kind: "exterior" | "living_room" | "kitchen"): string {
  const [dark, mid, light] = PALETTES[seed % PALETTES.length]!;
  const scene =
    kind === "exterior"
      ? `<rect x="250" y="190" width="300" height="190" fill="${mid}"/><polygon points="230,200 400,90 570,200" fill="${dark}"/><rect x="370" y="290" width="60" height="90" fill="${dark}"/><rect x="280" y="230" width="60" height="45" fill="${light}"/><rect x="460" y="230" width="60" height="45" fill="${light}"/><rect x="0" y="380" width="800" height="70" fill="${dark}" opacity=".25"/>`
      : kind === "living_room"
        ? `<rect x="0" y="330" width="800" height="120" fill="${dark}" opacity=".2"/><rect x="220" y="250" width="360" height="90" rx="20" fill="${dark}"/><rect x="240" y="210" width="320" height="60" rx="18" fill="${mid}"/><rect x="560" y="110" width="140" height="110" fill="${mid}" opacity=".7"/><rect x="100" y="120" width="90" height="120" fill="${light}" stroke="${dark}" stroke-width="6"/>`
        : `<rect x="0" y="300" width="800" height="150" fill="${dark}" opacity=".18"/><rect x="120" y="200" width="560" height="110" fill="${mid}"/><rect x="120" y="190" width="560" height="16" fill="${dark}"/><rect x="160" y="80" width="200" height="80" fill="${light}" stroke="${dark}" stroke-width="6"/><circle cx="560" cy="130" r="34" fill="${dark}" opacity=".6"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450"><rect width="800" height="450" fill="${light}"/>${scene}<text x="400" y="428" text-anchor="middle" font-family="sans-serif" font-size="24" font-weight="800" fill="${dark}" opacity=".6">DEMO · ILLUSTRATION</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

type Seed = {
  slug: string;
  title: string;
  category: string;
  lga: string;
  neighbourhood: string;
  bedrooms: number;
  bathrooms: number;
  toilets: number;
  rentPeriod: "annual" | "monthly";
  rentNaira: number;
  caution: number;
  service: number;
  legal: number;
  facilities: string[];
  accommodation?: "private" | "shared";
  furnishing?: "unfurnished" | "semi_furnished" | "furnished";
  checks: [boolean, boolean, boolean];
  negotiable?: boolean;
  point: [number, number];
  description: string;
};

const SEEDS: Seed[] = [
  { slug: "yaba-2bed", title: "2-bedroom flat close to the Yaba tech cluster", category: "two_bedroom", lga: "Lagos Mainland", neighbourhood: "Yaba", bedrooms: 2, bathrooms: 2, toilets: 3, rentPeriod: "annual", rentNaira: 2_800_000, caution: 300_000, service: 150_000, legal: 140_000, facilities: ["prepaid_meter", "borehole", "kitchen_cabinets", "pop_ceiling", "parking"], checks: [true, true, true], point: [6.509, 3.378], description: "Demo record. A second-floor two-bedroom flat in a block of six, with a prepaid meter and borehole." },
  { slug: "lekki-3bed", title: "3-bedroom apartment with pool in a gated estate", category: "three_bedroom", lga: "Eti-Osa", neighbourhood: "Lekki Phase 1", bedrooms: 3, bathrooms: 3, toilets: 4, rentPeriod: "annual", rentNaira: 9_500_000, caution: 1_000_000, service: 1_200_000, legal: 475_000, facilities: ["power_24h", "dedicated_transformer", "swimming_pool", "gym", "gated_estate", "cctv", "ensuite", "elevator"], furnishing: "semi_furnished", checks: [true, true, false], point: [6.447, 3.472], description: "Demo record. Serviced three-bedroom apartment in a gated estate with a pool, gym and dedicated transformer." },
  { slug: "surulere-selfcon", title: "Self-contained room near Bode Thomas", category: "self_contained", lga: "Surulere", neighbourhood: "Bode Thomas", bedrooms: 1, bathrooms: 1, toilets: 1, rentPeriod: "annual", rentNaira: 650_000, caution: 50_000, service: 0, legal: 0, facilities: ["prepaid_meter", "running_water", "tiled_floors"], checks: [true, false, false], negotiable: true, point: [6.499, 3.354], description: "Demo record. Self-contained room with its own kitchenette and bathroom, on a quiet street." },
  { slug: "akoka-hostel", title: "Student rooms five minutes from UNILAG", category: "student_hostel", lga: "Shomolu", neighbourhood: "Akoka", bedrooms: 1, bathrooms: 1, toilets: 1, rentPeriod: "annual", rentNaira: 450_000, caution: 30_000, service: 40_000, legal: 0, facilities: ["inverter_solar", "borehole", "study_area", "security", "wifi"], accommodation: "shared", furnishing: "furnished", checks: [true, false, true], point: [6.52, 3.391], description: "Demo record. Furnished student rooms with shared kitchen, study area and solar backup." },
  { slug: "ikeja-miniflat", title: "Mini flat off Allen Avenue", category: "mini_flat", lga: "Ikeja", neighbourhood: "Allen Avenue", bedrooms: 1, bathrooms: 1, toilets: 2, rentPeriod: "annual", rentNaira: 1_500_000, caution: 150_000, service: 100_000, legal: 75_000, facilities: ["prepaid_meter", "borehole", "parking", "security"], checks: [false, false, false], point: [6.603, 3.351], description: "Demo record. Room-and-parlour mini flat with a guest toilet, in a compound of four flats." },
  { slug: "gbagada-duplex", title: "4-bedroom semi-detached duplex with BQ", category: "semi_detached_house", lga: "Kosofe", neighbourhood: "Gbagada", bedrooms: 4, bathrooms: 5, toilets: 6, rentPeriod: "annual", rentNaira: 7_000_000, caution: 700_000, service: 500_000, legal: 350_000, facilities: ["generator", "prepaid_meter", "borehole", "water_treatment", "parking", "ensuite", "balcony", "playground"], checks: [true, true, true], point: [6.556, 3.388], description: "Demo record. Semi-detached duplex with boys' quarters, fitted kitchen and space for three cars." },
  { slug: "ajah-shared", title: "Room in a shared 3-bedroom flat, Ajah", category: "shared_apartment", lga: "Eti-Osa", neighbourhood: "Ajah", bedrooms: 1, bathrooms: 1, toilets: 1, rentPeriod: "monthly", rentNaira: 120_000, caution: 120_000, service: 0, legal: 0, facilities: ["prepaid_meter", "wifi", "laundry"], accommodation: "shared", furnishing: "furnished", checks: [true, false, false], point: [6.468, 3.569], description: "Demo record. Furnished room in a shared flat with two professionals; bills split equally." },
  { slug: "festac-2bed", title: "2-bedroom flat on a quiet Festac avenue", category: "two_bedroom", lga: "Amuwo-Odofin", neighbourhood: "Festac Town", bedrooms: 2, bathrooms: 2, toilets: 2, rentPeriod: "annual", rentNaira: 1_800_000, caution: 180_000, service: 120_000, legal: 90_000, facilities: ["prepaid_meter", "borehole", "pet_friendly", "parking"], checks: [true, true, false], point: [6.466, 3.284], description: "Demo record. Ground-floor flat with a small garden; pets welcome." },
  { slug: "vi-office", title: "Open-plan office floor, Victoria Island", category: "commercial", lga: "Eti-Osa", neighbourhood: "Victoria Island", bedrooms: 0, bathrooms: 2, toilets: 4, rentPeriod: "annual", rentNaira: 18_000_000, caution: 0, service: 3_000_000, legal: 900_000, facilities: ["power_24h", "elevator", "air_conditioning", "cctv", "parking"], checks: [true, true, true], point: [6.428, 3.421], description: "Demo record. 250 m² office floor with 24-hour power and six parking spaces." },
];

export const DEMO_LISTINGS: DemoListing[] = SEEDS.map((s, i) => {
  const pricing = { rentPeriod: s.rentPeriod, rentKobo: s.rentNaira * 100, upfrontMonths: s.rentPeriod === "monthly" ? 3 : 1, cautionDepositKobo: s.caution * 100, serviceChargeAnnualKobo: s.service * 100, legalFeeKobo: s.legal * 100, agencyFeeKobo: 0, otherCharges: [], negotiable: s.negotiable };
  const images = (["exterior", "living_room", "kitchen"] as const).map((k, j) => ({ id: `demo-${s.slug}-${j}`, url: art(i + j, k), caption: `Illustration (${k.replace("_", " ")})`, tag: k }));
  const checks = (["contact", "ownership", "inspection"] as const).map((c, j) => ({ check: c, done: s.checks[j]! }));
  const level = s.checks.every(Boolean) ? "property_verified" : s.checks[2] ? "inspected" : s.checks[1] ? "documents_reviewed" : s.checks[0] ? "contact_verified" : "unverified";
  const card: ListingCard = {
    id: `demo-${s.slug}`,
    title: s.title,
    category: s.category,
    listingType: "direct_landlord",
    location: { neighbourhood: s.neighbourhood, city: s.lga, lga: s.lga, state: "Lagos" },
    rentKobo: s.rentNaira * 100,
    rentPeriod: s.rentPeriod,
    annualRentKobo: s.rentPeriod === "annual" ? s.rentNaira * 100 : s.rentNaira * 1200,
    moveInTotalKobo: moveInBreakdown(pricing).totalKobo,
    bedrooms: s.bedrooms,
    bathrooms: s.bathrooms,
    toilets: s.toilets,
    furnishing: s.furnishing ?? "unfurnished",
    accommodation: s.accommodation ?? "private",
    facilities: s.facilities,
    verification: level,
    noAgencyFee: true,
    negotiable: Boolean(s.negotiable),
    imageUrl: images[0]!.url,
    imageCount: images.length,
    publishedAt: null,
    updatedAt: null,
    lastConfirmedAt: null,
    availableFrom: "2000-01-01T00:00:00.000Z",
    featured: i < 3,
    point: { lat: s.point[0], lng: s.point[1] },
  };
  return { card, description: s.description, pricing, checks, landlordLabel: "Demo landlord (fictional)", images };
});

export function demoListing(id: string) {
  return DEMO_LISTINGS.find((d) => d.card.id === id) ?? null;
}
