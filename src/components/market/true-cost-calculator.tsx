"use client";

import { useState } from "react";
import { api } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form";
import { HowWeCalculate, MODE_LABELS, TrueCostBreakdown, WorkplaceSelect, type Place, type TrueCostResponse } from "./true-cost-card";

const ctl = "h-11 w-full rounded-xl border border-cream-300 bg-white px-3 text-sm text-ink-900";
const num = (s: string) => Number(s.replace(/[^0-9]/g, "")) || 0;

export interface CalculatorDefaults {
  annualRentNaira?: number;
  utilitiesMonthlyNaira?: number;
  originZoneId?: string;
  workplaceZoneId?: string;
  listingTitle?: string;
}

/** Standalone calculator. Income is sent once for the ratio and never stored or shown to anyone else. */
export function TrueCostCalculator({ places, defaults }: { places: Place; defaults: CalculatorDefaults }) {
  const [rent, setRent] = useState(defaults.annualRentNaira ? String(defaults.annualRentNaira) : "");
  const [utilities, setUtilities] = useState(defaults.utilitiesMonthlyNaira ? String(defaults.utilitiesMonthlyNaira) : "");
  const [origin, setOrigin] = useState(defaults.originZoneId ?? "");
  const [dest, setDest] = useState(defaults.workplaceZoneId ?? "");
  const [mode, setMode] = useState("");
  const [income, setIncome] = useState("");
  const [result, setResult] = useState<TrueCostResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
      <form
        className="space-y-4 rounded-2xl border border-cream-300 bg-white p-5 shadow-card"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          if (!origin || !dest) return setError("Choose where you'd live and where you work");
          if (!num(rent)) return setError("Enter the yearly rent");
          setBusy(true);
          try {
            const r = await api<TrueCostResponse>("/api/commute/true-cost", {
              body: {
                annualRentNaira: num(rent),
                utilitiesMonthlyNaira: num(utilities),
                originZoneId: origin,
                workplaceZoneId: dest,
                ...(mode ? { mode } : {}),
                ...(num(income) ? { income: num(income) } : {}),
              },
            });
            setResult(r);
          } catch (err) {
            setError(err instanceof Error ? err.message : "Couldn't calculate");
          } finally {
            setBusy(false);
          }
        }}
      >
        {defaults.listingTitle ? <p className="rounded-xl bg-cream-50 px-3 py-2 text-sm text-ink-700">Prefilled from <strong>{defaults.listingTitle}</strong></p> : null}
        <label className="block text-sm font-medium text-ink-800">
          Yearly rent (₦)
          <input inputMode="numeric" value={rent} onChange={(e) => setRent(e.target.value)} placeholder="e.g. 1,200,000" className={`${ctl} mt-1`} />
        </label>
        <label className="block text-sm font-medium text-ink-800">
          Utilities and charges per month (₦, optional)
          <input inputMode="numeric" value={utilities} onChange={(e) => setUtilities(e.target.value)} placeholder="Electricity, water, service charge ÷ 12" className={`${ctl} mt-1`} />
        </label>
        <label className="block text-sm font-medium text-ink-800">
          Where you&apos;d live
          <select value={origin} onChange={(e) => setOrigin(e.target.value)} className={`${ctl} mt-1`}>
            <option value="">Choose an area</option>
            {places.zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
          </select>
        </label>
        <div className="block text-sm font-medium text-ink-800">
          <label htmlFor="calc-dest">Where you work or study</label>
          <WorkplaceSelect id="calc-dest" value={dest} onChange={setDest} places={places} className="mt-1" />
        </div>
        <label className="block text-sm font-medium text-ink-800">
          How you&apos;d travel
          <select value={mode} onChange={(e) => setMode(e.target.value)} className={`${ctl} mt-1`}>
            <option value="">Cheapest typical option</option>
            {["mixed", "danfo", "brt", "keke", "ride_hailing"].map((m) => <option key={m} value={m}>{MODE_LABELS[m]}</option>)}
          </select>
        </label>
        <label className="block text-sm font-medium text-ink-800">
          Monthly take-home income (₦, optional)
          <input inputMode="numeric" autoComplete="off" value={income} onChange={(e) => setIncome(e.target.value)} placeholder="Used once to show affordability" className={`${ctl} mt-1`} />
          <span className="mt-1 block text-xs font-normal text-ink-500">Not saved, not logged and never shown to landlords.</span>
        </label>
        <FormError message={error} />
        <Button type="submit" loading={busy} className="w-full">Calculate true cost</Button>
      </form>
      <div className="space-y-4">
        {result ? (
          <div className="rounded-2xl border border-cream-300 bg-white p-5 shadow-card">
            <TrueCostBreakdown r={result} />
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-cream-300 bg-white p-8 text-sm text-ink-600">
            Your result will appear here: rent, utilities and commute per month, with a low–high range and how long the trip takes.
          </div>
        )}
        <HowWeCalculate />
      </div>
    </div>
  );
}
