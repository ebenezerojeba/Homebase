import "server-only";
import { createHash } from "node:crypto";
import { errors } from "@/lib/errors";
import { lgaFromText } from "@/lib/lagos";
import { categoryFromText, facilityFromText, listingFingerprint } from "@/lib/marketplace";
import { connectDb } from "@/server/db";
import { readSpreadsheet, excelSerialToISO, SpreadsheetError } from "@/server/import/spreadsheet";
import { ListingImportBatch, User } from "@/server/models";
import type { Actor } from "@/server/auth/actor";
import { audit } from "./audit";
import { requirePermission } from "./commute";
import { createListingFor, duplicateCheck, listingInput, type ListingInput } from "./listings";
import { notify } from "./notifications";
import { isApprovedPartner } from "./partners";

export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 500;

/** Columns, in template order. Only the starred ones are required. */
export const IMPORT_COLUMNS: { key: string; required?: boolean; help: string }[] = [
  { key: "title", required: true, help: "Short title, e.g. “2-bedroom flat with prepaid meter”" },
  { key: "property_type", required: true, help: "e.g. Self-contained, Mini flat, 2-bedroom apartment, Duplex, Boys' quarters, Commercial property" },
  { key: "lga", required: true, help: "One of Lagos State's 20 LGAs, e.g. Lagos Mainland, Eti-Osa, Surulere" },
  { key: "neighbourhood", required: true, help: "e.g. Yaba, Lekki Phase 1, Bode Thomas" },
  { key: "address", help: "Street address. Kept private; used for duplicate checks and shown only after a confirmed inspection" },
  { key: "rent", required: true, help: "Asking rent in naira, digits only (1200000) or with k/m (1.2m)" },
  { key: "payment_frequency", required: true, help: "annual, quarterly, monthly or nightly" },
  { key: "upfront_periods", help: "Monthly/quarterly rent: periods paid before moving in (default 1)" },
  { key: "negotiable", help: "yes or no" },
  { key: "service_charge", help: "Per year, naira" },
  { key: "caution_fee", help: "Refundable caution deposit, naira" },
  { key: "legal_fee", help: "Naira" },
  { key: "agency_fee", help: "Naira. Must be 0 for direct-landlord listings" },
  { key: "other_charges", help: "Label: amount; Label: amount (one-off), e.g. “Waste: 15000; Estate dues: 50000”" },
  { key: "bedrooms", required: true, help: "Number" },
  { key: "bathrooms", required: true, help: "Number" },
  { key: "toilets", help: "Number (leave blank if unknown)" },
  { key: "furnishing", help: "unfurnished, semi-furnished or furnished (default unfurnished)" },
  { key: "shared", help: "yes if facilities are shared with other occupants" },
  { key: "amenities", help: "Separated by commas, e.g. “Prepaid meter, Borehole, Parking space”. Only list what the property has" },
  { key: "description", required: true, help: "At least 40 characters. No phone numbers" },
  { key: "image_references", help: "Optional file names or links, kept as a note. Photos must be uploaded to Homebase separately" },
  { key: "available_from", required: true, help: "Date (YYYY-MM-DD or DD/MM/YYYY) or “now”" },
  { key: "listing_type", help: "direct (owner) or representative: caretaker, family member, property manager or agent (default direct)" },
  { key: "owner_name", help: "Representatives: the owner's name (private)" },
  { key: "landlord_email", help: "Admin imports only: the landlord's Homebase account email" },
  { key: "verification_status", help: "Optional, recorded as a note only. Homebase runs its own checks" },
  { key: "source_note", help: "Optional: where this record came from" },
  { key: "latitude", help: "Optional map point" },
  { key: "longitude", help: "Optional map point" },
];

export function importTemplateCsv(): string {
  // Header row only: Homebase never ships sample listings that could be mistaken for real ones.
  return "﻿" + IMPORT_COLUMNS.map((c) => c.key).join(",") + "\r\n";
}

const key = (h: string) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

function money(raw: string, label: string, errs: string[], required = false): number {
  const s = raw.trim().toLowerCase().replace(/[₦,\s]|ngn|naira/g, "");
  if (!s) {
    if (required) errs.push(`${label} is required`);
    return 0;
  }
  const m = s.match(/^(\d+(?:\.\d+)?)(k|m)?$/);
  if (!m) {
    errs.push(`${label} must be a number in naira (got “${raw.trim()}”)`);
    return 0;
  }
  const n = Number(m[1]) * (m[2] === "m" ? 1_000_000 : m[2] === "k" ? 1_000 : 1);
  if (!Number.isFinite(n) || n > 10_000_000_000) {
    errs.push(`${label} is too large`);
    return 0;
  }
  return Math.round(n);
}

function int(raw: string, label: string, errs: string[], required = false): number | null {
  const s = raw.trim();
  if (!s) {
    if (required) errs.push(`${label} is required`);
    return null;
  }
  if (!/^\d+$/.test(s)) {
    errs.push(`${label} must be a whole number`);
    return null;
  }
  return Number(s);
}

const yes = (s: string) => /^(y|yes|true|1)$/i.test(s.trim());

function date(raw: string, errs: string[]): string | null {
  const s = raw.trim();
  if (!s) {
    errs.push("available_from is required");
    return null;
  }
  if (/^(now|immediately|available now|today)$/i.test(s)) return new Date().toISOString().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2]!.padStart(2, "0")}-${dmy[1]!.padStart(2, "0")}`;
  if (/^\d+(\.\d+)?$/.test(s)) {
    const iso = excelSerialToISO(Number(s));
    if (iso) return iso;
  }
  errs.push(`available_from must be a date like 2026-12-01 or 01/12/2026 (got “${s}”)`);
  return null;
}

const PERIODS: Record<string, "annual" | "quarterly" | "monthly" | "nightly"> = {
  annual: "annual", annually: "annual", yearly: "annual", year: "annual", "per annum": "annual", pa: "annual", "per year": "annual",
  quarterly: "quarterly", quarter: "quarterly", "per quarter": "quarterly",
  monthly: "monthly", month: "monthly", "per month": "monthly",
  nightly: "nightly", night: "nightly", daily: "nightly", "per night": "nightly",
};

const REPS: Record<string, "agent" | "caretaker" | "property_manager" | "family_member"> = {
  representative: "property_manager", agent: "agent", caretaker: "caretaker", "property manager": "property_manager", manager: "property_manager", "family member": "family_member", family: "family_member",
};

export interface MappedRow {
  row: number;
  input?: ListingInput;
  landlordEmail: string | null;
  imageRefs: string[];
  note: string | null;
  errors: string[];
  warnings: string[];
}

/** Converts one spreadsheet row into validated listing input. Nothing is guessed: unknown values are errors. */
export function mapImportRow(r: Record<string, string>, row: number): MappedRow {
  const e: string[] = [];
  const w: string[] = [];
  const g = (k: string) => (r[k] ?? "").trim();

  const category = categoryFromText(g("property_type"));
  if (!g("property_type")) e.push("property_type is required");
  else if (!category) e.push(`Unknown property_type “${g("property_type")}”`);
  const lga = lgaFromText(g("lga"));
  if (!g("lga")) e.push("lga is required");
  else if (!lga) e.push(`“${g("lga")}” isn't one of Lagos State's 20 LGAs`);
  if (!g("neighbourhood")) e.push("neighbourhood is required");

  const periodRaw = g("payment_frequency").toLowerCase();
  const rentPeriod = PERIODS[periodRaw];
  if (!periodRaw) e.push("payment_frequency is required");
  else if (!rentPeriod) e.push(`payment_frequency must be annual, quarterly, monthly or nightly (got “${g("payment_frequency")}”)`);

  const amenities: string[] = [];
  for (const a of g("amenities").split(/[,;|\n]/).map((x) => x.trim()).filter(Boolean)) {
    const f = facilityFromText(a);
    if (f) amenities.push(f);
    else w.push(`Amenity “${a}” isn't recognised and was left out`);
  }

  const other: { label: string; amountNaira: number; recurrence: "once" }[] = [];
  for (const part of g("other_charges").split(";").map((x) => x.trim()).filter(Boolean)) {
    const m = part.match(/^(.+?)[:=]\s*(.+)$/);
    if (!m) {
      e.push(`other_charges entry “${part}” must look like “Label: amount”`);
      continue;
    }
    const amount = money(m[2]!, `Charge “${m[1]!.trim()}”`, e, true);
    if (amount > 0) other.push({ label: m[1]!.trim().slice(0, 60), amountNaira: amount, recurrence: "once" });
  }

  const typeRaw = g("listing_type").toLowerCase();
  const listingType = !typeRaw || /^(direct|owner|landlord|direct landlord)$/.test(typeRaw) ? "direct_landlord" : REPS[typeRaw] ? "authorised_representative" : null;
  if (!listingType) e.push(`listing_type must be direct or representative (got “${g("listing_type")}”)`);

  const furnRaw = g("furnishing").toLowerCase().replace(/[\s_]+/g, "-");
  const furnishing = !furnRaw ? "unfurnished" : furnRaw === "semi-furnished" || furnRaw === "semi" ? "semi_furnished" : furnRaw === "furnished" || furnRaw === "unfurnished" ? furnRaw : null;
  if (!furnishing) e.push("furnishing must be unfurnished, semi-furnished or furnished");

  const lat = g("latitude");
  const lng = g("longitude");
  let location: { lat: number; lng: number } | null = null;
  if (lat || lng) {
    const la = Number(lat);
    const ln = Number(lng);
    // Lagos State bounding box, roughly: a point outside it is almost certainly a mistake.
    if (!Number.isFinite(la) || !Number.isFinite(ln) || la < 6.3 || la > 6.75 || ln < 2.65 || ln > 4.4) e.push("latitude/longitude must both be set and inside Lagos State");
    else location = { lat: la, lng: ln };
  }

  const verificationClaim = g("verification_status");
  if (verificationClaim) w.push("verification_status is kept as a note only; Homebase runs its own checks");
  const imageRefs = g("image_references").split(/[,;\n|]/).map((x) => x.trim()).filter(Boolean).slice(0, 30).map((x) => x.slice(0, 300));
  if (imageRefs.length) w.push("Image references are saved as a note. Upload the photos to the listing on Homebase");

  const draft = {
    listingType: listingType ?? "direct_landlord",
    representative: listingType === "authorised_representative" ? { relationship: REPS[typeRaw] ?? "property_manager", ownerName: g("owner_name") || undefined } : undefined,
    title: g("title"),
    description: g("description"),
    category: category ?? "two_bedroom",
    address: { state: "Lagos", lga: lga ?? g("lga"), neighbourhood: g("neighbourhood"), line1: g("address") || undefined },
    location,
    bedrooms: int(g("bedrooms"), "bedrooms", e, true) ?? 0,
    bathrooms: int(g("bathrooms"), "bathrooms", e, true) ?? 0,
    toilets: int(g("toilets"), "toilets", e),
    furnishing: furnishing ?? "unfurnished",
    accommodation: yes(g("shared")) ? "shared" : "private",
    facilities: [...new Set(amenities)],
    pricing: {
      rentPeriod: rentPeriod ?? "annual",
      rentNaira: money(g("rent"), "rent", e, true),
      negotiable: yes(g("negotiable")),
      upfrontMonths: int(g("upfront_periods"), "upfront_periods", e) ?? 1,
      cautionDepositNaira: money(g("caution_fee"), "caution_fee", e),
      serviceChargeAnnualNaira: money(g("service_charge"), "service_charge", e),
      agencyFeeNaira: money(g("agency_fee"), "agency_fee", e),
      legalFeeNaira: money(g("legal_fee"), "legal_fee", e),
      otherCharges: other,
    },
    availableFrom: date(g("available_from"), e) ?? "",
  };
  let input: ListingInput | undefined;
  if (!e.length) {
    const parsed = listingInput.safeParse(draft);
    if (parsed.success) input = parsed.data;
    else for (const i of parsed.error.issues) e.push(`${i.path.join(".") || "row"}: ${i.message}`);
  }
  if (!g("address")) w.push("No street address, so duplicate checks are limited");
  const note = [g("source_note") && `Source: ${g("source_note")}`, verificationClaim && `Source's verification claim (not checked): ${verificationClaim}`].filter(Boolean).join(" · ") || null;
  return { row, input, landlordEmail: g("landlord_email").toLowerCase() || null, imageRefs, note, errors: e, warnings: w };
}

type Channel = "bulk_import" | "partner_import";

async function authorise(actor: Actor): Promise<Channel> {
  if (actor.role === "admin") {
    requirePermission(actor, "moderation");
    return "bulk_import";
  }
  if (actor.role === "landlord" && (await isApprovedPartner(actor.userId))) return "partner_import";
  throw errors.forbidden("Bulk import is for Homebase admins and approved property partners");
}

export interface ImportPreviewRow {
  row: number;
  title: string;
  location: string;
  rent: string;
  landlord: string | null;
  ok: boolean;
  errors: string[];
  warnings: string[];
}

async function analyse(actor: Actor, channel: Channel, fileName: string, buf: Buffer) {
  if (buf.length === 0) throw errors.validation("The file is empty");
  if (buf.length > MAX_IMPORT_BYTES) throw errors.tooLarge("Import files must be 2 MB or smaller");
  let rows: string[][];
  try {
    rows = readSpreadsheet(fileName, buf);
  } catch (e) {
    if (e instanceof SpreadsheetError) throw errors.validation(e.message);
    throw errors.validation("Couldn't read this file. Upload a CSV or .xlsx spreadsheet.");
  }
  const [header, ...body] = rows;
  if (!header) throw errors.validation("The file has no header row");
  const keys = header.map(key);
  const missing = IMPORT_COLUMNS.filter((c) => c.required && !keys.includes(c.key)).map((c) => c.key);
  if (missing.length) throw errors.validation(`Missing columns: ${missing.join(", ")}. Download the template to see every column.`);
  const dataRows = body.map((cells, i) => ({ cells, row: i + 2 })).filter((r) => r.cells.some((c) => (c ?? "").trim() !== ""));
  if (dataRows.length > MAX_IMPORT_ROWS) throw errors.validation(`Import at most ${MAX_IMPORT_ROWS} rows at a time`);
  if (!dataRows.length) throw errors.validation("The file has no data rows");

  const mapped = dataRows.map(({ cells, row }) => mapImportRow(Object.fromEntries(keys.map((k, i) => [k, cells[i] ?? ""])), row));

  // Resolve owners: admin imports name a landlord account per row; partner imports are always the partner's own.
  const owners = new Map<string, string>();
  if (channel === "bulk_import") {
    const emails = [...new Set(mapped.map((m) => m.landlordEmail).filter(Boolean))] as string[];
    const users = await User.find({ email: { $in: emails }, role: "landlord", status: "active" }).select("email").lean();
    for (const u of users) owners.set(u.email, u._id.toString());
  } else {
    const me = await User.findById(actor.userId).select("email").lean();
    for (const m of mapped) {
      if (m.landlordEmail && m.landlordEmail !== me?.email) m.errors.push("Partners can only import their own properties (leave landlord_email blank)");
    }
  }
  const ownerOf = (m: MappedRow) => (channel === "partner_import" ? actor.userId : m.landlordEmail ? (owners.get(m.landlordEmail) ?? null) : null);

  const seen = new Map<string, number>();
  for (const m of mapped) {
    if (channel === "bulk_import") {
      if (!m.landlordEmail) m.errors.push("landlord_email is required: every listing must belong to a real landlord account");
      else if (!owners.has(m.landlordEmail)) m.errors.push(`No active landlord account uses ${m.landlordEmail}. Ask them to sign up first`);
    }
    if (!m.input) continue;
    const fp = listingFingerprint({ ...m.input.address, category: m.input.category, bedrooms: m.input.bedrooms });
    if (!fp) continue;
    const owner = ownerOf(m);
    const within = seen.get(`${owner}|${fp}`);
    if (within) m.errors.push(`Same property as row ${within}`);
    else seen.set(`${owner}|${fp}`, m.row);
    if (owner && !within) {
      const dup = await duplicateCheck(owner, fp);
      if (dup.own) m.errors.push(`Already on Homebase: “${dup.own.title}”`);
      else if (dup.other) m.warnings.push("Another account lists a property at this address; it will be flagged for review");
    }
  }
  return { mapped, ownerOf };
}

const naira = (n: number) => `₦${n.toLocaleString("en-NG")}`;

export async function previewImport(actor: Actor, fileName: string, buf: Buffer) {
  const channel = await authorise(actor);
  await connectDb();
  const { mapped } = await analyse(actor, channel, fileName, buf);
  const rows: ImportPreviewRow[] = mapped.map((m) => ({
    row: m.row,
    title: m.input?.title ?? "",
    location: m.input ? `${m.input.address.neighbourhood}, ${m.input.address.lga}` : "",
    rent: m.input ? `${naira(m.input.pricing.rentNaira)} ${m.input.pricing.rentPeriod}` : "",
    landlord: m.landlordEmail,
    ok: m.errors.length === 0,
    errors: m.errors,
    warnings: m.warnings,
  }));
  return { channel, total: rows.length, valid: rows.filter((r) => r.ok).length, invalid: rows.filter((r) => !r.ok).length, rows };
}

/**
 * Imports the rows that passed validation as drafts. Rows with errors are skipped and reported. Nothing is
 * published: each draft still needs photos, the landlord's confirmation and Homebase checks.
 */
export async function commitImport(actor: Actor, fileName: string, buf: Buffer) {
  const channel = await authorise(actor);
  await connectDb();
  const { mapped, ownerOf } = await analyse(actor, channel, fileName, buf);
  const valid = mapped.filter((m) => m.errors.length === 0 && m.input);
  if (!valid.length) throw errors.validation("No rows passed validation. Fix the errors in the preview and upload again.");
  const sha256 = createHash("sha256").update(buf).digest("hex");
  const batch = await ListingImportBatch.create({
    createdBy: actor.userId,
    channel,
    fileName: fileName.slice(0, 200),
    sha256,
    rowCount: mapped.length,
    createdCount: 0,
    errorCount: mapped.length - valid.length,
    listingIds: [],
    rowErrors: mapped.filter((m) => m.errors.length).map((m) => ({ row: m.row, messages: m.errors })),
  });
  const created: string[] = [];
  const failed: { row: number; messages: string[] }[] = [];
  const perLandlord = new Map<string, number>();
  for (const m of valid) {
    const owner = ownerOf(m)!;
    try {
      const l = await createListingFor(actor, owner, m.input!, { channel, enteredBy: actor.userId, importBatchId: batch._id.toString(), note: m.note, imageRefs: m.imageRefs });
      created.push(l._id.toString());
      perLandlord.set(owner, (perLandlord.get(owner) ?? 0) + 1);
    } catch (e) {
      failed.push({ row: m.row, messages: [e instanceof Error ? e.message : "Couldn't create this listing"] });
    }
  }
  await ListingImportBatch.updateOne(
    { _id: batch._id },
    { $set: { listingIds: created, createdCount: created.length, errorCount: mapped.length - created.length }, $push: { rowErrors: { $each: failed } } },
  );
  await audit(actor, "listing.import", "ListingImportBatch", batch._id.toString(), { channel, rows: mapped.length, created: created.length, skipped: mapped.length - created.length });
  if (channel === "bulk_import") {
    for (const [owner, n] of perLandlord) {
      await notify({
        userId: owner,
        type: "listing_update",
        title: `Homebase added ${n} draft listing${n === 1 ? "" : "s"} for you`,
        body: "Please check every detail and price. Nothing is published until Homebase confirms them with you.",
        link: "/landlord/listings",
        dedupeKey: `import:${batch._id}:${owner}`,
      });
    }
  }
  return { batchId: batch._id.toString(), created: created.length, skipped: mapped.length - created.length, failed };
}

export async function recentImports(actor: Actor) {
  await connectDb();
  return ListingImportBatch.find(actor.role === "admin" ? {} : { createdBy: actor.userId }).sort({ createdAt: -1 }).limit(20).select("-listingIds").lean();
}
