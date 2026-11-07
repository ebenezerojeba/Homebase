import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { LAGOS_LGAS, LAGOS_NEIGHBOURHOODS, lgaFromText } from "@/lib/lagos";
import {
  CATEGORY_PROFILE,
  FACILITY_GROUPS,
  LISTING_CATEGORIES,
  LISTING_FACILITIES,
  categoryBedroomProblem,
  categoryFromText,
  confirmationAge,
  deriveVerification,
  facilityFromText,
  listingFingerprint,
} from "@/lib/marketplace";
import { annualRentKobo, moveInBreakdown } from "@/lib/pricing";
import { DEMO_LISTINGS } from "@/lib/demo-data";
import { excelSerialToISO, parseCsv, parseXlsx, readSpreadsheet } from "@/server/import/spreadsheet";
import { importTemplateCsv, mapImportRow } from "@/server/services/listing-import";

/** Minimal .xlsx writer for tests (deflate entries; readers here don't check CRCs). */
function xlsx(rows: (string | number)[][]): Buffer {
  const strings: string[] = [];
  const sIdx = (s: string) => (strings.includes(s) ? strings.indexOf(s) : strings.push(s) - 1);
  const col = (i: number) => String.fromCharCode(65 + i);
  const sheet = `<?xml version="1.0"?><worksheet><sheetData>${rows
    .map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => (typeof v === "number" ? `<c r="${col(ci)}${ri + 1}"><v>${v}</v></c>` : `<c r="${col(ci)}${ri + 1}" t="s"><v>${sIdx(v)}</v></c>`)).join("")}</row>`)
    .join("")}</sheetData></worksheet>`;
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const files: [string, string][] = [
    ["xl/workbook.xml", `<workbook><sheets><sheet name="Listings" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>`],
    ["xl/sharedStrings.xml", `<sst>${strings.map((s) => `<si><t>${esc(s)}</t></si>`).join("")}</sst>`],
    ["xl/worksheets/sheet1.xml", sheet],
  ];
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of files) {
    const raw = Buffer.from(text);
    const data = deflateRawSync(raw);
    const n = Buffer.from(name);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(data.length, 18);
    lh.writeUInt32LE(raw.length, 22);
    lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(8, 10);
    ch.writeUInt32LE(data.length, 20);
    ch.writeUInt32LE(raw.length, 24);
    ch.writeUInt16LE(n.length, 28);
    ch.writeUInt32LE(offset, 42);
    locals.push(lh, n, data);
    centrals.push(ch, n);
    offset += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

const goodRow = {
  title: "2-bedroom flat with prepaid meter",
  property_type: "2 bedroom",
  lga: "lagos mainland",
  neighbourhood: "Yaba",
  address: "4 Herbert Macaulay Way",
  rent: "2.5m",
  payment_frequency: "Annual",
  negotiable: "yes",
  service_charge: "150,000",
  caution_fee: "₦250000",
  legal_fee: "",
  agency_fee: "0",
  other_charges: "Waste: 15000; Estate dues: 50k",
  bedrooms: "2",
  bathrooms: "2",
  toilets: "3",
  furnishing: "semi-furnished",
  amenities: "Prepaid meter, Borehole, Parking space, Jacuzzi",
  description: "Spacious two-bedroom flat on the second floor with a prepaid meter, borehole and secure parking.",
  image_references: "front.jpg, kitchen.jpg",
  available_from: "01/12/2026",
  verification_status: "verified",
  landlord_email: "owner@example.com",
};

describe("Lagos vocabulary", () => {
  it("has the 20 LGAs, each with starter neighbourhoods", () => {
    expect(LAGOS_LGAS).toHaveLength(20);
    for (const l of LAGOS_LGAS) expect(LAGOS_NEIGHBOURHOODS[l].length).toBeGreaterThan(0);
    expect(lgaFromText("eti osa")).toBe("Eti-Osa");
    expect(lgaFromText("Somolu")).toBe("Shomolu");
    expect(lgaFromText("Yaba")).toBeNull(); // a neighbourhood is never guessed into an LGA
  });

  it("covers every requested category and amenity, each amenity in one group", () => {
    for (const c of ["four_bedroom", "detached_house", "semi_detached_house", "terraced_house", "boys_quarters", "commercial", "student_hostel", "single_room"]) expect(LISTING_CATEGORIES).toContain(c);
    for (const f of ["power_24h", "dedicated_transformer", "water_treatment", "playground", "pet_friendly"]) expect(LISTING_FACILITIES).toContain(f);
    const grouped = FACILITY_GROUPS.flatMap((g) => g.items);
    expect(new Set(grouped).size).toBe(grouped.length);
    expect([...grouped].sort()).toEqual([...LISTING_FACILITIES].sort());
    expect(Object.keys(CATEGORY_PROFILE).sort()).toEqual([...LISTING_CATEGORIES].sort());
  });

  it("enforces category bedroom counts and parses import wording", () => {
    expect(categoryBedroomProblem("two_bedroom", 3)).toMatch(/2 bedrooms/);
    expect(categoryBedroomProblem("two_bedroom", 2)).toBeNull();
    expect(categoryBedroomProblem("duplex", 5)).toBeNull();
    expect(categoryFromText("BQ")).toBe("boys_quarters");
    expect(categoryFromText("Self contain")).toBe("self_contained");
    expect(categoryFromText("castle")).toBeNull();
    expect(facilityFromText("24/7 power")).toBe("power_24h");
    expect(facilityFromText("helipad")).toBeNull();
  });
});

describe("pricing", () => {
  it("supports quarterly rent in the annual figure and the upfront total", () => {
    const p = { rentPeriod: "quarterly" as const, rentKobo: 50_000_000, upfrontMonths: 2, cautionDepositKobo: 10_000_000, serviceChargeAnnualKobo: 0 };
    expect(annualRentKobo(p)).toBe(200_000_000);
    const b = moveInBreakdown(p);
    expect(b.lines[0]).toMatchObject({ label: "Rent (2 quarters upfront)", amountKobo: 100_000_000 });
    expect(b.totalKobo).toBe(110_000_000);
  });
});

describe("verification and freshness", () => {
  it("is 'Verified' only when contact, ownership and inspection are all recorded", () => {
    const at = new Date();
    expect(deriveVerification({})).toBe("unverified");
    expect(deriveVerification({}, true)).toBe("pending");
    expect(deriveVerification({ contact: { at } })).toBe("contact_verified");
    expect(deriveVerification({ contact: { at }, ownership: { at } })).toBe("documents_reviewed");
    expect(deriveVerification({ ownership: { at }, inspection: { at } })).toBe("inspected");
    expect(deriveVerification({ contact: { at }, ownership: { at }, inspection: { at } })).toBe("property_verified");
    expect(deriveVerification({ contact: { at }, ownership: null, inspection: { at: null } })).toBe("contact_verified");
  });

  it("labels confirmation age honestly", () => {
    const now = new Date("2026-11-20T12:00:00Z");
    expect(confirmationAge(null, now)).toMatchObject({ stale: true, label: "Availability not confirmed yet" });
    expect(confirmationAge(new Date("2026-11-17T12:00:00Z"), now)).toMatchObject({ days: 3, stale: false });
    expect(confirmationAge(new Date("2026-11-09T12:00:00Z"), now)).toMatchObject({ days: 11, stale: true });
  });

  it("fingerprints the same address the same way and refuses without a street", () => {
    const a = listingFingerprint({ lga: "Lagos Mainland", neighbourhood: "Yaba", line1: "No. 4 Herbert Macaulay Street", category: "two_bedroom", bedrooms: 2 });
    const b = listingFingerprint({ lga: "lagos mainland", neighbourhood: "YABA", line1: "4, Herbert Macaulay St.", category: "two_bedroom", bedrooms: 2 });
    expect(a).toBe(b);
    expect(listingFingerprint({ lga: "Ikeja", neighbourhood: "Ogba", line1: "", category: "mini_flat", bedrooms: 1 })).toBeNull();
  });
});

describe("spreadsheet import parsing", () => {
  it("parses CSV with quotes, embedded commas/newlines, BOM and semicolons", () => {
    expect(parseCsv('﻿a,b\r\n"x, y","line1\nline2"\r\n')).toEqual([["a", "b"], ["x, y", "line1\nline2"]]);
    expect(parseCsv("a;b\n1;2")).toEqual([["a", "b"], ["1", "2"]]);
    expect(() => parseCsv('a\n"open')).toThrow(/unclosed/);
  });

  it("reads the first sheet of an .xlsx, keeping row numbers and Excel dates", () => {
    const buf = xlsx([["title", "rent", "available_from"], ["Flat & garden", 1200000, 46357], [], ["Second", 900000, "now"]]);
    const rows = parseXlsx(buf);
    expect(rows[0]).toEqual(["title", "rent", "available_from"]);
    expect(rows[1]).toEqual(["Flat & garden", "1200000", "46357"]);
    expect(rows[2]).toEqual([]);
    expect(rows[3]![0]).toBe("Second");
    expect(excelSerialToISO(46357)).toBe("2026-12-01");
    expect(readSpreadsheet("listings.xlsx", buf)).toEqual(rows);
    expect(() => readSpreadsheet("old.xls", Buffer.from("x"))).toThrow(/xlsx or CSV/);
  });

  it("maps a good row without guessing, and keeps claims and image refs as notes", () => {
    const m = mapImportRow(goodRow, 2);
    expect(m.errors).toEqual([]);
    expect(m.input).toMatchObject({
      category: "two_bedroom",
      address: { lga: "Lagos Mainland", neighbourhood: "Yaba", line1: "4 Herbert Macaulay Way" },
      toilets: 3,
      furnishing: "semi_furnished",
      availableFrom: "2026-12-01",
      pricing: { rentNaira: 2_500_000, negotiable: true, serviceChargeAnnualNaira: 150_000, cautionDepositNaira: 250_000, otherCharges: [{ label: "Waste", amountNaira: 15_000 }, { label: "Estate dues", amountNaira: 50_000 }] },
    });
    expect(m.input!.facilities).toEqual(["prepaid_meter", "borehole", "parking"]);
    expect(m.warnings.join(" ")).toMatch(/Jacuzzi/);
    expect(m.warnings.join(" ")).toMatch(/note only/);
    expect(m.imageRefs).toEqual(["front.jpg", "kitchen.jpg"]);
    expect(m.note).toMatch(/not checked/);
  });

  it("rejects bad rows with specific messages", () => {
    const m = mapImportRow({ ...goodRow, lga: "Yaba", rent: "two million", payment_frequency: "weekly", bedrooms: "3", available_from: "soon", agency_fee: "50000" }, 7);
    const e = m.errors.join(" | ");
    expect(m.input).toBeUndefined();
    expect(e).toMatch(/isn't one of Lagos State's 20 LGAs/);
    expect(e).toMatch(/rent must be a number/);
    expect(e).toMatch(/payment_frequency/);
    expect(e).toMatch(/available_from/);
    // Category/bedroom and agency-fee rules come from the same validation as the form once basics pass.
    const m2 = mapImportRow({ ...goodRow, bedrooms: "3", agency_fee: "50000" }, 8);
    expect(m2.errors.join(" ")).toMatch(/2 bedrooms/);
    expect(m2.errors.join(" ")).toMatch(/agency fee/);
  });

  it("ships a header-only template (no sample listings)", () => {
    const lines = importTemplateCsv().trim().split(/\r\n/);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("landlord_email");
  });
});

describe("demo mode isolation", () => {
  it("labels demo records with non-database ids and uses illustrations", () => {
    expect(DEMO_LISTINGS.length).toBeGreaterThan(0);
    for (const d of DEMO_LISTINGS) {
      expect(d.card.id).toMatch(/^demo-/);
      expect(d.card.id).not.toMatch(/^[a-f0-9]{24}$/);
      expect(d.description).toMatch(/^Demo record/);
      for (const img of d.images) expect(decodeURIComponent(img.url)).toContain("DEMO · ILLUSTRATION");
    }
  });

  it("is never imported by live code (only the /demo pages)", () => {
    const root = path.resolve(__dirname, "../../src");
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = path.join(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(f) && readFileSync(p, "utf8").includes("demo-data") && !p.includes(`${path.sep}demo${path.sep}`) && !p.endsWith("demo-data.ts")) offenders.push(p);
      }
    };
    walk(root);
    expect(offenders).toEqual([]);
  });
});
