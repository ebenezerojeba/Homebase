import "server-only";
import { inflateRawSync } from "node:zlib";

/**
 * Minimal, dependency-free readers for listing imports: RFC 4180 CSV and the first worksheet of an
 * Excel .xlsx file. Only cell values are read (no formulas are evaluated, no macros, no external links).
 */

export class SpreadsheetError extends Error {}

const MAX_UNZIPPED_BYTES = 25 * 1024 * 1024;

/* ---------------- CSV ---------------- */

export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.slice(0, src.search(/\r?\n|$/));
  const delim = [",", ";", "\t"].map((d) => [d, firstLine.split(d).length] as const).sort((a, b) => b[1] - a[1])[0]![0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else inQuotes = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"' && cell === "") inQuotes = true;
    else if (ch === delim) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (inQuotes) throw new SpreadsheetError("The CSV file has an unclosed quote");
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows; // blank rows are kept so row numbers match the file
}

/* ---------------- ZIP (for .xlsx) ---------------- */

function readZip(buf: Buffer): Map<string, () => Buffer> {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new SpreadsheetError("This isn't a valid .xlsx file");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const files = new Map<string, () => Buffer>();
  let total = 0;
  for (let n = 0; n < count; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new SpreadsheetError("This .xlsx file is damaged");
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const size = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString("utf8");
    p += 46 + nameLen + extraLen + commentLen;
    total += size;
    if (total > MAX_UNZIPPED_BYTES) throw new SpreadsheetError("This spreadsheet is too large once unpacked");
    files.set(name, () => {
      if (buf.readUInt32LE(local) !== 0x04034b50) throw new SpreadsheetError("This .xlsx file is damaged");
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const data = buf.subarray(start, start + compSize);
      if (method === 0) return Buffer.from(data);
      if (method === 8) return inflateRawSync(data, { maxOutputLength: Math.max(size, 1) + 1024 });
      throw new SpreadsheetError("This .xlsx file uses an unsupported compression method");
    });
  }
  return files;
}

const decodeXml = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_m, e: string) => {
    const k = e.toLowerCase();
    if (k === "amp") return "&";
    if (k === "lt") return "<";
    if (k === "gt") return ">";
    if (k === "quot") return '"';
    if (k === "apos") return "'";
    const code = k.startsWith("#x") ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
    return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
  });

const textOf = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => decodeXml(m[1]!)).join("");
const attr = (tag: string, name: string) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] ?? null;

function colIndex(ref: string): number {
  const letters = ref.match(/^[A-Z]+/i)?.[0]?.toUpperCase() ?? "";
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** Reads the first worksheet into rows of strings. Numbers stay as written in the cell value. */
export function parseXlsx(buf: Buffer): string[][] {
  const files = readZip(buf);
  const get = (name: string) => files.get(name)?.().toString("utf8") ?? null;
  const workbook = get("xl/workbook.xml");
  if (!workbook) throw new SpreadsheetError("This .xlsx file has no workbook");
  const firstSheet = workbook.match(/<sheet\b[^>]*>/)?.[0];
  const rid = firstSheet ? (attr(firstSheet, "r:id") ?? attr(firstSheet, "id")) : null;
  const rels = get("xl/_rels/workbook.xml.rels") ?? "";
  let target = "worksheets/sheet1.xml";
  if (rid) {
    const rel = [...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0]).find((r) => attr(r, "Id") === rid);
    target = (rel && attr(rel, "Target")) ?? target;
  }
  const sheetPath = target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
  const sheet = get(sheetPath);
  if (!sheet) throw new SpreadsheetError("Couldn't find the first worksheet");
  const sharedXml = get("xl/sharedStrings.xml");
  const shared = sharedXml ? [...sharedXml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]!.replace(/<rPh\b[\s\S]*?<\/rPh>/g, ""))) : [];

  const rows: string[][] = [];
  for (const rm of sheet.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
    const rowNum = Number(attr(rm[1]!, "r")) || rows.length + 1;
    const row: string[] = [];
    let seq = 0;
    for (const cm of rm[2]!.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const a = cm[1]!;
      const inner = cm[2] ?? "";
      const ref = attr(a, "r");
      const idx = ref ? colIndex(ref) : seq;
      seq = idx + 1;
      const t = attr(a, "t");
      const v = inner.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      let value = "";
      if (t === "s") value = shared[Number(v)] ?? "";
      else if (t === "inlineStr") value = textOf(inner);
      else if (t === "b") value = v === "1" ? "TRUE" : "FALSE";
      else value = v != null ? decodeXml(v) : "";
      row[idx] = value;
    }
    while (rows.length < rowNum - 1) rows.push([]); // keep spreadsheet row numbers aligned
    rows[rowNum - 1] = Array.from(row, (c) => c ?? "");
  }
  while (rows.length && !rows[rows.length - 1]!.some((c) => c.trim() !== "")) rows.pop();
  return rows;
}

/** Excel stores dates as serial day numbers (1900 date system). */
export function excelSerialToISO(serial: number): string | null {
  if (!Number.isFinite(serial) || serial < 1 || serial > 100_000) return null;
  const ms = Date.UTC(1899, 11, 30) + Math.round(serial) * 86400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

export function readSpreadsheet(fileName: string, buf: Buffer): string[][] {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".xlsx") || (buf[0] === 0x50 && buf[1] === 0x4b)) return parseXlsx(buf);
  if (lower.endsWith(".xls")) throw new SpreadsheetError("Old .xls files aren't supported. Save as .xlsx or CSV and try again.");
  return parseCsv(buf.toString("utf8"));
}
