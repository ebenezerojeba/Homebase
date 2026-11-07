"use client";

import { AlertTriangle, Bus, Clock, Info } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { formatNaira } from "@/lib/money";

export interface TrueCostResponse {
  rentMonthlyNaira: number;
  utilitiesMonthlyNaira: number;
  commute: null | {
    minNaira: number;
    typicalNaira: number;
    maxNaira: number;
    oneWayMinutes: { min: number; typical: number; max: number };
    weeklyMinutesTypical: number;
    mode: string;
    dataSource: string;
    lastVerifiedAt: string;
    stale: boolean;
    lowConfidence: boolean;
  };
  total: null | { minNaira: number; typicalNaira: number; maxNaira: number };
  affordability: null | { label: string; percentOfIncome: number };
  unavailableReason: null | "no_fare";
  origin: { id: string; name: string } | null;
  destination: { id: string; name: string };
  suggestion: { id: string; name: string } | null;
  utilitiesIncluded: boolean;
}

export const MODE_LABELS: Record<string, string> = { mixed: "Mixed (bus + keke)", danfo: "Danfo / bus", brt: "BRT", keke: "Keke", okada: "Okada", ride_hailing: "Ride-hailing", ferry: "Ferry", private_car: "Own car" };
const SOURCE_LABELS: Record<string, string> = { field_survey: "Field survey", partner: "Partner data", crowdsource: "Commuter reports", manual_estimate: "Estimate" };
const AFFORD_TONE: Record<string, string> = {
  Comfortable: "bg-emerald-50 text-emerald-800",
  Manageable: "bg-sky-50 text-sky-700",
  Stretched: "bg-amber-50 text-amber-700",
  "High risk": "bg-rose-50 text-rose-700",
};

export interface Place {
  zones: { id: string; name: string }[];
  workplaces: { id: string; name: string; zoneId: string }[];
}

/** Workplace picker: curated workplaces first (mapped to their zone), then every area. */
export function WorkplaceSelect({ value, onChange, places, id, className }: { value: string; onChange: (v: string) => void; places: Place; id?: string; className?: string }) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={cn("h-11 w-full rounded-xl border border-cream-300 bg-white px-3 text-sm text-ink-900", className)}>
      <option value="">Choose where you work or study</option>
      {places.workplaces.length ? (
        <optgroup label="Workplaces">
          {places.workplaces.map((w) => <option key={w.id} value={w.zoneId}>{w.name}</option>)}
        </optgroup>
      ) : null}
      <optgroup label="Areas">
        {places.zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
      </optgroup>
    </select>
  );
}

export function TrueCostBreakdown({ r }: { r: TrueCostResponse }) {
  if (r.unavailableReason === "no_fare" || !r.commute || !r.total) {
    return (
      <div className="space-y-2 rounded-xl bg-amber-50 p-4 text-sm text-amber-700">
        <p className="flex items-center gap-2 font-semibold"><AlertTriangle className="size-4" aria-hidden /> Commute data not available yet</p>
        <p className="text-ink-700">
          {r.origin ? <>We don&apos;t have fares from {r.origin.name} to {r.destination.name} yet, so we won&apos;t guess.</> : <>This home isn&apos;t linked to a commute area yet, so we can&apos;t estimate the commute.</>}
          {r.suggestion ? <> The nearest area with data is <strong>{r.suggestion.name}</strong>.</> : null}
        </p>
        <p className="text-ink-700">Rent works out to <strong className="tabular">{formatNaira(r.rentMonthlyNaira)}</strong>/month{r.utilitiesMonthlyNaira ? <> plus about <strong className="tabular">{formatNaira(r.utilitiesMonthlyNaira)}</strong> in utilities and charges</> : null}.</p>
      </div>
    );
  }
  const c = r.commute;
  return (
    <div className="space-y-4">
      <dl className="divide-y divide-cream-200 rounded-xl border border-cream-200 text-sm">
        <Row label="Rent (per month)" value={formatNaira(r.rentMonthlyNaira)} />
        <Row label={r.utilitiesIncluded ? "Utilities & charges (per month)" : "Utilities & charges"} value={r.utilitiesIncluded ? formatNaira(r.utilitiesMonthlyNaira) : "Not stated"} />
        <Row label={`Commute (${MODE_LABELS[c.mode] ?? c.mode}, 22 days)`} value={`${formatNaira(c.minNaira)} – ${formatNaira(c.maxNaira)}`} hint={`Typically ${formatNaira(c.typicalNaira)}`} />
        <div className="flex items-baseline justify-between gap-4 bg-ink-900 px-4 py-3 text-white first:rounded-t-xl last:rounded-b-xl">
          <dt className="font-semibold">True monthly cost</dt>
          <dd className="tabular text-right">
            <span className="text-xl font-extrabold">{formatNaira(r.total.typicalNaira)}</span>
            <span className="block text-xs text-ink-300">range {formatNaira(r.total.minNaira)} – {formatNaira(r.total.maxNaira)}</span>
          </dd>
        </div>
      </dl>
      <div className="flex flex-wrap gap-2 text-xs">
        <span className="inline-flex items-center gap-1 rounded-full bg-cream-100 px-2.5 py-1 font-semibold text-ink-700"><Clock className="size-3.5" aria-hidden /> ~{c.oneWayMinutes.typical} min one way ({c.oneWayMinutes.min}–{c.oneWayMinutes.max})</span>
        <span className="inline-flex items-center gap-1 rounded-full bg-cream-100 px-2.5 py-1 font-semibold text-ink-700"><Bus className="size-3.5" aria-hidden /> ~{Math.round(c.weeklyMinutesTypical / 60)} hrs commuting a week</span>
        <span className="rounded-full bg-cream-100 px-2.5 py-1 font-semibold text-ink-700">Source: {SOURCE_LABELS[c.dataSource] ?? c.dataSource}</span>
        {c.stale ? <span className="rounded-full bg-amber-50 px-2.5 py-1 font-semibold text-amber-700">Fare data over 90 days old</span> : null}
        {c.lowConfidence ? <span className="rounded-full bg-amber-50 px-2.5 py-1 font-semibold text-amber-700">Low confidence estimate</span> : null}
        {r.affordability ? <span className={cn("rounded-full px-2.5 py-1 font-bold", AFFORD_TONE[r.affordability.label])}>{r.affordability.label} · {r.affordability.percentOfIncome}% of income</span> : null}
      </div>
      <p className="text-xs text-ink-500">From {r.origin?.name} to {r.destination.name}. Fares last checked {new Date(c.lastVerifiedAt).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" })}. Estimates, not quotes — real fares change with fuel prices and traffic.</p>
    </div>
  );
}

function Row({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 px-4 py-3">
      <dt className="text-ink-600">{label}</dt>
      <dd className="tabular text-right font-semibold text-ink-900">
        {value}
        {hint ? <span className="block text-xs font-normal text-ink-500">{hint}</span> : null}
      </dd>
    </div>
  );
}

export function HowWeCalculate() {
  return (
    <details className="rounded-xl bg-cream-50 p-3 text-xs text-ink-600">
      <summary className="flex cursor-pointer items-center gap-1.5 font-semibold text-ink-800"><Info className="size-3.5" aria-hidden /> How we calculate</summary>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        <li>Rent per month = yearly rent ÷ 12.</li>
        <li>Utilities = what the landlord stated (electricity, water, service charge ÷ 12, other monthly charges).</li>
        <li>Commute = return fare × 22 working days, shown as a low–high range with a typical figure. Peak-hour surcharges are included in the high end.</li>
        <li>Affordability compares the typical total with your private monthly income: up to 30% Comfortable, up to 40% Manageable, up to 50% Stretched, above 50% High risk.</li>
        <li>If we don&apos;t have fare data for a route we say so — we never guess.</li>
      </ul>
    </details>
  );
}

/** True Cost card on a listing page. Uses the saved workplace by default; income is never displayed back. */
export function TrueCostCard({ listingId, places, signedIn, defaultZoneId, hasIncome }: { listingId: string; places: Place; signedIn: boolean; defaultZoneId: string | null; hasIncome: boolean }) {
  const [zone, setZone] = useState(defaultZoneId ?? "");
  const [income, setIncome] = useState("");
  const [result, setResult] = useState<TrueCostResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(z: string) {
    if (!z) return;
    setBusy(true);
    setError(null);
    try {
      const n = Number(income.replace(/[^0-9]/g, ""));
      const r = await api<TrueCostResponse>(`/api/properties/${listingId}/true-cost`, { body: { workplace_zone_id: z, ...(n > 0 ? { income: n } : {}) } });
      setResult(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't calculate");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!defaultZoneId) return;
    const t = setTimeout(() => void run(defaultZoneId), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <section className="space-y-4 rounded-2xl border border-cream-300 bg-white p-5 shadow-card" aria-labelledby="true-cost-title">
      <div>
        <h2 id="true-cost-title" className="text-lg font-extrabold text-ink-900">True monthly cost</h2>
        <p className="text-sm text-ink-600">Rent + utilities + your commute, per month.</p>
      </div>
      <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
        <label className="sr-only" htmlFor="tc-workplace">Workplace</label>
        <WorkplaceSelect id="tc-workplace" value={zone} onChange={(v) => { setZone(v); void run(v); }} places={places} />
        {!signedIn || !hasIncome ? (
          <>
            <label className="sr-only" htmlFor="tc-income">Monthly income (optional, not saved)</label>
            <input id="tc-income" inputMode="numeric" autoComplete="off" value={income} onChange={(e) => setIncome(e.target.value)} onBlur={() => zone && void run(zone)} placeholder="Income/month (optional)" className="h-11 rounded-xl border border-cream-300 bg-white px-3 text-sm sm:w-48" />
          </>
        ) : null}
      </div>
      {!signedIn ? (
        <p className="text-xs text-ink-500"><Link href={`/login?next=/homes/${listingId}`} className="font-semibold text-emerald-700 hover:underline">Sign in</Link> to save your workplace and see true cost on every home. Income you type here is used once and never saved or shown to the landlord.</p>
      ) : !defaultZoneId ? (
        <p className="text-xs text-ink-500"><Link href="/tenant/commute" className="font-semibold text-emerald-700 hover:underline">Set your workplace</Link> once to see true cost on every listing.</p>
      ) : null}
      {busy ? <p className="text-sm text-ink-500" aria-live="polite">Calculating…</p> : null}
      {error ? <p className="text-sm font-medium text-rose-700" role="alert">{error}</p> : null}
      {result && !busy ? <TrueCostBreakdown r={result} /> : null}
      <HowWeCalculate />
    </section>
  );
}
