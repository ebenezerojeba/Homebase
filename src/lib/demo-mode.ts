import "server-only";
import { env } from "./env";
import { DEMO_LISTINGS } from "./demo-data";
import type { ListingCard } from "@/server/services/listings";

/**
 * Demo homes on the public homepage and search. Controlled by DEMO_LISTINGS (default "on").
 * Set DEMO_LISTINGS=off once real listings are live. Demo homes are never stored in the database,
 * always carry a DEMO label and open their own /demo pages, where enquiries and payments are disabled.
 */
export function demoListingsEnabled(): boolean {
  return env().DEMO_LISTINGS === "on";
}

export function isDemoId(id: string) {
  return id.startsWith("demo-");
}

/** Applies the common search filters to the demo homes (so a search for Yaba shows Yaba examples). */
export function demoCards(f: Record<string, string> = {}): ListingCard[] {
  if (!demoListingsEnabled()) return [];
  const has = (s: string, sub: string) => s.toLowerCase().includes(sub.toLowerCase());
  const cats = (f.category ?? "").split(",").filter(Boolean);
  const facilities = (f.facilities ?? "").split(",").filter(Boolean);
  let out = DEMO_LISTINGS.map((d) => d.card).filter((c) => {
    if (f.q && ![c.title, c.location.neighbourhood, c.location.lga].some((s) => has(s, f.q!))) return false;
    if (f.lga && c.location.lga !== f.lga) return false;
    if (f.neighbourhood && !has(c.location.neighbourhood, f.neighbourhood)) return false;
    if (cats.length && !cats.includes(c.category)) return false;
    if (facilities.length && !facilities.every((x) => c.facilities.includes(x))) return false;
    if (f.bedrooms && c.bedrooms < Number(f.bedrooms)) return false;
    if (f.bathrooms && c.bathrooms < Number(f.bathrooms)) return false;
    if (f.min_price && c.annualRentKobo < Number(f.min_price) * 100) return false;
    if (f.max_price && c.annualRentKobo > Number(f.max_price) * 100) return false;
    if (f.furnishing && c.furnishing !== f.furnishing) return false;
    if (f.accommodation && c.accommodation !== f.accommodation) return false;
    if (f.verified === "true" && c.verification !== "property_verified") return false;
    if (f.student_friendly === "true" && c.category !== "student_hostel") return false;
    return true;
  });
  if (f.sort === "price_asc") out = [...out].sort((a, b) => a.annualRentKobo - b.annualRentKobo);
  if (f.sort === "price_desc") out = [...out].sort((a, b) => b.annualRentKobo - a.annualRentKobo);
  return out;
}
