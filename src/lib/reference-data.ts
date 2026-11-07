/**
 * Reference data. Institution points are approximate main-campus locations (public knowledge), used
 * only for "approximate distance to campus" — the UI labels distances as approximate.
 */
export const INSTITUTIONS = [
  { slug: "unilag", name: "University of Lagos", shortName: "UNILAG", city: "Lagos", state: "Lagos", lat: 6.5158, lng: 3.3896, campuses: ["Akoka", "Idi-Araba (CMUL)"] },
  { slug: "lasu", name: "Lagos State University", shortName: "LASU", city: "Lagos", state: "Lagos", lat: 6.4685, lng: 3.2003, campuses: ["Ojo", "Epe", "Ikeja (LASUCOM)"] },
  { slug: "yabatech", name: "Yaba College of Technology", shortName: "YABATECH", city: "Lagos", state: "Lagos", lat: 6.5185, lng: 3.372, campuses: ["Yaba", "Epe"] },
  { slug: "lasustech", name: "Lagos State University of Science and Technology", shortName: "LASUSTECH", city: "Ikorodu", state: "Lagos", lat: 6.6346, lng: 3.5103, campuses: ["Ikorodu"] },
  { slug: "covenant", name: "Covenant University", shortName: "Covenant", city: "Ota", state: "Ogun", lat: 6.6718, lng: 3.1581, campuses: ["Canaanland, Ota"] },
  { slug: "ui", name: "University of Ibadan", shortName: "UI", city: "Ibadan", state: "Oyo", lat: 7.4443, lng: 3.8995, campuses: ["Main campus"] },
  { slug: "oau", name: "Obafemi Awolowo University", shortName: "OAU", city: "Ile-Ife", state: "Osun", lat: 7.5185, lng: 4.5214, campuses: ["Ile-Ife"] },
  { slug: "unn", name: "University of Nigeria, Nsukka", shortName: "UNN", city: "Nsukka", state: "Enugu", lat: 6.8676, lng: 7.4067, campuses: ["Nsukka", "Enugu"] },
  { slug: "abu", name: "Ahmadu Bello University", shortName: "ABU", city: "Zaria", state: "Kaduna", lat: 11.1517, lng: 7.6544, campuses: ["Samaru", "Kongo"] },
  { slug: "uniben", name: "University of Benin", shortName: "UNIBEN", city: "Benin City", state: "Edo", lat: 6.4004, lng: 5.615, campuses: ["Ugbowo", "Ekehuan"] },
  { slug: "babcock", name: "Babcock University", shortName: "Babcock", city: "Ilishan-Remo", state: "Ogun", lat: 6.892, lng: 3.718, campuses: ["Ilishan-Remo"] },
  { slug: "uniport", name: "University of Port Harcourt", shortName: "UNIPORT", city: "Port Harcourt", state: "Rivers", lat: 4.902, lng: 6.92, campuses: ["Choba", "Abuja Park", "Delta Park"] },
] as const;

/** Development seed only: approximate Lagos zone centroids. */
export const DEV_LAGOS_ZONES: { name: string; lat: number; lng: number; type: "residential" | "commercial" | "mixed" }[] = [
  { name: "Victoria Island", lat: 6.4281, lng: 3.4219, type: "commercial" },
  { name: "Ikoyi", lat: 6.45, lng: 3.435, type: "mixed" },
  { name: "Lekki Phase 1", lat: 6.4474, lng: 3.4723, type: "mixed" },
  { name: "Lekki Phase 2", lat: 6.4405, lng: 3.53, type: "residential" },
  { name: "Ajah", lat: 6.4672, lng: 3.5694, type: "residential" },
  { name: "Oniru", lat: 6.437, lng: 3.45, type: "mixed" },
  { name: "Ikate", lat: 6.442, lng: 3.49, type: "residential" },
  { name: "Sangotedo", lat: 6.47, lng: 3.63, type: "residential" },
  { name: "Lagos Island (Marina)", lat: 6.452, lng: 3.395, type: "commercial" },
  { name: "Yaba", lat: 6.5095, lng: 3.3711, type: "mixed" },
  { name: "Akoka", lat: 6.528, lng: 3.389, type: "residential" },
  { name: "Surulere", lat: 6.4969, lng: 3.355, type: "residential" },
  { name: "Ebute Metta", lat: 6.485, lng: 3.38, type: "residential" },
  { name: "Ikeja GRA", lat: 6.58, lng: 3.355, type: "mixed" },
  { name: "Ikeja CBD (Alausa)", lat: 6.605, lng: 3.355, type: "commercial" },
  { name: "Maryland", lat: 6.57, lng: 3.367, type: "mixed" },
  { name: "Ilupeju", lat: 6.553, lng: 3.357, type: "mixed" },
  { name: "Gbagada", lat: 6.55, lng: 3.385, type: "residential" },
  { name: "Ogudu / Ojota", lat: 6.58, lng: 3.39, type: "residential" },
  { name: "Magodo", lat: 6.62, lng: 3.385, type: "residential" },
  { name: "Ojodu / Berger", lat: 6.64, lng: 3.365, type: "residential" },
  { name: "Ketu", lat: 6.595, lng: 3.39, type: "residential" },
  { name: "Oshodi", lat: 6.555, lng: 3.343, type: "mixed" },
  { name: "Isolo", lat: 6.53, lng: 3.32, type: "residential" },
  { name: "Mushin", lat: 6.53, lng: 3.35, type: "residential" },
  { name: "Agege", lat: 6.615, lng: 3.32, type: "residential" },
  { name: "Ikotun / Egbe", lat: 6.55, lng: 3.265, type: "residential" },
  { name: "Festac", lat: 6.467, lng: 3.283, type: "residential" },
  { name: "Apapa", lat: 6.4489, lng: 3.359, type: "commercial" },
  { name: "Ikorodu", lat: 6.615, lng: 3.505, type: "residential" },
];

export const DEV_WORKPLACES: { name: string; zone: string; lat: number; lng: number }[] = [
  { name: "Victoria Island CBD", zone: "Victoria Island", lat: 6.4281, lng: 3.4219 },
  { name: "Ikoyi (Awolowo Road)", zone: "Ikoyi", lat: 6.449, lng: 3.432 },
  { name: "Ikeja CBD / Alausa", zone: "Ikeja CBD (Alausa)", lat: 6.605, lng: 3.355 },
  { name: "Lekki Phase 1 (Admiralty Way)", zone: "Lekki Phase 1", lat: 6.447, lng: 3.472 },
  { name: "Marina / Broad Street", zone: "Lagos Island (Marina)", lat: 6.452, lng: 3.395 },
  { name: "Apapa Port", zone: "Apapa", lat: 6.4489, lng: 3.359 },
  { name: "Yaba tech cluster (Herbert Macaulay)", zone: "Yaba", lat: 6.5095, lng: 3.3711 },
  { name: "Ikeja GRA", zone: "Ikeja GRA", lat: 6.58, lng: 3.355 },
  { name: "Maryland / Anthony", zone: "Maryland", lat: 6.57, lng: 3.367 },
  { name: "Oniru / Landmark", zone: "Oniru", lat: 6.437, lng: 3.45 },
];

export const ISLAND_ZONES = new Set(["Victoria Island", "Ikoyi", "Lekki Phase 1", "Lekki Phase 2", "Ajah", "Oniru", "Ikate", "Sangotedo", "Lagos Island (Marina)"]);
