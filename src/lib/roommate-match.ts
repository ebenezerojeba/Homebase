/**
 * Roommate compatibility (pure). Uses only housing logistics and lifestyle habits people choose to
 * share. It deliberately ignores gender, religion, ethnicity, age, disability and other protected or
 * sensitive attributes — none of those are collected or scored.
 */
export interface MatchProfile {
  budgetMinMonthlyKobo: number;
  budgetMaxMonthlyKobo: number;
  preferredAreas: string[];
  commuteZoneIds: string[];
  institutionId?: string | null;
  moveInDate: Date;
  arrangement: "own_room" | "shared_room" | "any";
  lifestyle: {
    cleanliness: number;
    smoking: "never" | "outside_only" | "yes";
    pets: "no_pets" | "okay_with_pets" | "have_pets";
    sleep: "early" | "flexible" | "late";
    guests: "rarely" | "sometimes" | "often";
    noise: "quiet" | "moderate" | "lively";
    cooking: "rarely" | "sometimes" | "daily";
  };
}

export interface MatchResult {
  score: number;
  budget: { overlapKobo: number; compatible: boolean };
  location: { shared: string[]; compatible: boolean };
  moveIn: { daysApart: number; compatible: boolean };
  shared: string[];
  differences: string[];
}

const ORDINAL = {
  sleep: ["early", "flexible", "late"],
  guests: ["rarely", "sometimes", "often"],
  noise: ["quiet", "moderate", "lively"],
  cooking: ["rarely", "sometimes", "daily"],
} as const;

const LABEL: Record<string, string> = {
  cleanliness: "Cleanliness",
  smoking: "Smoking",
  pets: "Pets",
  sleep: "Sleep schedule",
  guests: "Guests",
  noise: "Noise level",
  cooking: "Cooking",
};

function ordinalScore(a: string, b: string, scale: readonly string[]): number {
  const d = Math.abs(scale.indexOf(a) - scale.indexOf(b));
  return d === 0 ? 1 : d === 1 ? 0.5 : 0;
}

function smokingScore(a: string, b: string): number {
  if (a === b) return 1;
  if (a === "yes" || b === "yes") return a === "never" || b === "never" ? 0 : 0.4;
  return 0.6; // never vs outside_only
}

function petsScore(a: string, b: string): number {
  if (a === "have_pets" && b === "no_pets") return 0;
  if (b === "have_pets" && a === "no_pets") return 0;
  return a === b ? 1 : 0.7;
}

const norm = (s: string) => s.trim().toLowerCase();

export function matchRoommates(a: MatchProfile, b: MatchProfile): MatchResult {
  // Budget (25): overlap of monthly ranges.
  const overlap = Math.max(0, Math.min(a.budgetMaxMonthlyKobo, b.budgetMaxMonthlyKobo) - Math.max(a.budgetMinMonthlyKobo, b.budgetMinMonthlyKobo));
  const widest = Math.max(1, Math.max(a.budgetMaxMonthlyKobo - a.budgetMinMonthlyKobo, b.budgetMaxMonthlyKobo - b.budgetMinMonthlyKobo));
  const touching = Math.min(a.budgetMaxMonthlyKobo, b.budgetMaxMonthlyKobo) >= Math.max(a.budgetMinMonthlyKobo, b.budgetMinMonthlyKobo);
  const budgetScore = touching ? Math.min(1, 0.5 + overlap / widest / 2) : 0;

  // Location (20): shared areas, commute zones or institution.
  const areasA = new Set(a.preferredAreas.map(norm));
  const sharedAreas = b.preferredAreas.filter((x) => areasA.has(norm(x)));
  const zonesA = new Set(a.commuteZoneIds);
  const sharedZones = b.commuteZoneIds.filter((z) => zonesA.has(z));
  const sameInstitution = Boolean(a.institutionId && a.institutionId === b.institutionId);
  const anyPref = a.preferredAreas.length + a.commuteZoneIds.length === 0 || b.preferredAreas.length + b.commuteZoneIds.length === 0;
  const locationScore = sharedAreas.length || sharedZones.length || sameInstitution ? 1 : anyPref ? 0.5 : 0;

  // Move-in (15): within 2 weeks full, fading to 0 at 90 days.
  const daysApart = Math.round(Math.abs(a.moveInDate.getTime() - b.moveInDate.getTime()) / 86400_000);
  const moveScore = daysApart <= 14 ? 1 : Math.max(0, 1 - (daysApart - 14) / 76);

  // Arrangement (5)
  const arrangementScore = a.arrangement === "any" || b.arrangement === "any" || a.arrangement === b.arrangement ? 1 : 0;

  // Lifestyle (35)
  const la = a.lifestyle;
  const lb = b.lifestyle;
  const parts: [keyof MatchProfile["lifestyle"], number, number][] = [
    ["cleanliness", 9, Math.max(0, 1 - Math.abs(la.cleanliness - lb.cleanliness) / 3)],
    ["smoking", 8, smokingScore(la.smoking, lb.smoking)],
    ["pets", 5, petsScore(la.pets, lb.pets)],
    ["sleep", 6, ordinalScore(la.sleep, lb.sleep, ORDINAL.sleep)],
    ["guests", 3, ordinalScore(la.guests, lb.guests, ORDINAL.guests)],
    ["noise", 3, ordinalScore(la.noise, lb.noise, ORDINAL.noise)],
    ["cooking", 1, ordinalScore(la.cooking, lb.cooking, ORDINAL.cooking)],
  ];
  const shared: string[] = [];
  const differences: string[] = [];
  for (const [key, , s] of parts) {
    if (s >= 0.99) shared.push(LABEL[key]!);
    else if (s <= 0.5) differences.push(LABEL[key]!);
  }
  const lifestyle = parts.reduce((sum, [, w, s]) => sum + w * s, 0);
  const score = Math.round(budgetScore * 25 + locationScore * 20 + moveScore * 15 + arrangementScore * 5 + lifestyle);

  if (touching) shared.unshift("Budget"); else differences.unshift("Budget");
  if (locationScore === 1) shared.unshift("Location");
  if (moveScore >= 0.8) shared.push("Move-in timing"); else if (moveScore < 0.4) differences.push("Move-in timing");

  return {
    score: Math.max(0, Math.min(100, score)),
    budget: { overlapKobo: overlap, compatible: touching },
    location: { shared: [...sharedAreas, ...(sameInstitution ? ["Same institution"] : [])], compatible: locationScore >= 0.5 },
    moveIn: { daysApart, compatible: moveScore >= 0.5 },
    shared,
    differences,
  };
}
