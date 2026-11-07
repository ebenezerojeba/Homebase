/**
 * Lagos State's 20 Local Government Areas, with a starter list of well-known neighbourhoods in each.
 *
 * This is geography (place names), not listing data. Several neighbourhoods straddle LGA boundaries
 * (for example Maryland, Gbagada, Abule Egba, Ogba); the landlord's chosen LGA is what a listing records.
 * Admins manage the live list in the database (Admin → Locations); this file only seeds it and is the
 * fallback when the database list is empty.
 */
export const LAGOS_LGAS = [
  "Agege",
  "Ajeromi-Ifelodun",
  "Alimosho",
  "Amuwo-Odofin",
  "Apapa",
  "Badagry",
  "Epe",
  "Eti-Osa",
  "Ibeju-Lekki",
  "Ifako-Ijaiye",
  "Ikeja",
  "Ikorodu",
  "Kosofe",
  "Lagos Island",
  "Lagos Mainland",
  "Mushin",
  "Ojo",
  "Oshodi-Isolo",
  "Shomolu",
  "Surulere",
] as const;
export type LagosLga = (typeof LAGOS_LGAS)[number];

export const LAGOS_NEIGHBOURHOODS: Record<LagosLga, string[]> = {
  Agege: ["Agege", "Dopemu", "Orile Agege", "Oko-Oba", "Pen Cinema"],
  "Ajeromi-Ifelodun": ["Ajegunle", "Layeni", "Olodi"],
  Alimosho: ["Egbeda", "Idimu", "Ikotun", "Igando", "Ipaja", "Ayobo", "Akowonjo", "Abule Egba", "Gowon Estate", "Iyana Ipaja"],
  "Amuwo-Odofin": ["Festac Town", "Amuwo Odofin", "Mile 2", "Satellite Town", "Abule Ado", "Kirikiri"],
  Apapa: ["Apapa", "Apapa GRA", "Ijora"],
  Badagry: ["Badagry", "Ajara", "Ibereko", "Agbara"],
  Epe: ["Epe", "Eredo", "Ejirin", "Noforija"],
  "Eti-Osa": ["Victoria Island", "Ikoyi", "Lekki Phase 1", "Oniru", "Ikate", "Agungi", "Osapa London", "Jakande", "Chevron", "Ikota", "Ajah", "Badore", "Sangotedo", "Lekki Phase 2", "Idado", "Ologolo"],
  "Ibeju-Lekki": ["Awoyaya", "Lakowe", "Abijo", "Eleko", "Bogije", "Ibeju", "Akodo"],
  "Ifako-Ijaiye": ["Ifako", "Ijaiye", "Ojokoro", "Agbado", "Iju", "Fagba"],
  Ikeja: ["Ikeja GRA", "Allen Avenue", "Alausa", "Opebi", "Oregun", "Ogba", "Omole Phase 1", "Ojodu", "Agidingbi", "Adeniyi Jones", "Maryland"],
  Ikorodu: ["Ikorodu", "Ebute", "Ijede", "Igbogbo", "Imota", "Odogunyan", "Agric"],
  Kosofe: ["Ketu", "Mile 12", "Ojota", "Ogudu", "Magodo", "Anthony Village", "Gbagada", "Alapere", "Ikosi", "Mende", "Omole Phase 2"],
  "Lagos Island": ["Lagos Island", "Marina", "Obalende", "Onikan", "Isale Eko", "Broad Street"],
  "Lagos Mainland": ["Yaba", "Ebute Metta", "Oyingbo", "Alagomeji", "Sabo", "Iwaya", "Otto", "Iddo", "Jibowu", "Abule Ijesha"],
  Mushin: ["Mushin", "Idi-Araba", "Papa Ajao", "Ilasamaja", "Odi-Olowo", "Palm Avenue"],
  Ojo: ["Ojo", "Alaba", "Iba", "Okokomaiko", "Igbo Elerin", "Ijanikin"],
  "Oshodi-Isolo": ["Oshodi", "Isolo", "Ejigbo", "Okota", "Ajao Estate", "Mafoluku", "Ago Palace"],
  Shomolu: ["Shomolu", "Bariga", "Akoka", "Pedro", "Fadeyi", "Onipanu", "Palmgrove"],
  Surulere: ["Surulere", "Aguda", "Ojuelegba", "Ijesha", "Adeniran Ogunsanya", "Bode Thomas", "Itire", "Lawanson", "Masha", "Iponri"],
};

export function isLagosLga(s: string): s is LagosLga {
  return (LAGOS_LGAS as readonly string[]).includes(s);
}

/** Case- and punctuation-insensitive LGA match for imports ("eti osa" → "Eti-Osa"). */
export function lgaFromText(s: string): LagosLga | null {
  const k = (x: string) => x.toLowerCase().replace(/[^a-z]/g, "");
  const t = k(s);
  if (!t) return null;
  // Spelling variants only. A neighbourhood name in the LGA column is rejected, not guessed.
  const aliases: Record<string, LagosLga> = { somolu: "Shomolu", etiosa: "Eti-Osa", ibejulekki: "Ibeju-Lekki", oshodiisolo: "Oshodi-Isolo" };
  return LAGOS_LGAS.find((l) => k(l) === t) ?? aliases[t] ?? null;
}

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
