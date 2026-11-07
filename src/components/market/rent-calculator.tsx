"use client";

import { useState } from "react";
import { formatKobo } from "@/lib/money";
import { rentalCost } from "@/lib/pricing";

const FIELDS = [
  ["annualRent", "Yearly rent", "Total rent for one year"],
  ["caution", "Caution deposit", "Refundable deposit, if any"],
  ["service", "Service charge (per year)", "Estate or building charges"],
  ["electricity", "Electricity (per month)", "Prepaid units, bills or estate supply"],
  ["water", "Water (per month)", "Vendor, borehole share, etc."],
  ["once", "Other one-off charges", "Legal / agreement fee, etc."],
  ["moving", "Moving costs", "Van, cleaning, repairs"],
] as const;

type Key = (typeof FIELDS)[number][0];
const toKobo = (s: string) => (Number(s.replace(/[^0-9]/g, "")) || 0) * 100;

/** Pure client-side maths using the same helper as listing pages. */
export function RentCalculator() {
  const [v, setV] = useState<Record<Key, string>>({ annualRent: "", caution: "", service: "", electricity: "", water: "", once: "", moving: "" });
  const r = rentalCost({
    annualRentKobo: toKobo(v.annualRent),
    cautionDepositKobo: toKobo(v.caution),
    serviceChargeAnnualKobo: toKobo(v.service),
    electricityMonthlyKobo: toKobo(v.electricity),
    waterMonthlyKobo: toKobo(v.water),
    otherOnceKobo: toKobo(v.once),
    movingKobo: toKobo(v.moving),
  });
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <form className="space-y-3 rounded-2xl border border-cream-300 bg-white p-5 shadow-card" onSubmit={(e) => e.preventDefault()}>
        {FIELDS.map(([k, l, hint]) => (
          <label key={k} className="block text-sm font-medium text-ink-800">
            {l} (₦)
            <input inputMode="numeric" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} placeholder="0" className="mt-1 h-11 w-full rounded-xl border border-cream-300 bg-white px-3 text-sm" />
            <span className="mt-0.5 block text-xs font-normal text-ink-500">{hint}</span>
          </label>
        ))}
        <p className="text-xs text-ink-500">Agency fee is left out on purpose: homes listed as “No agency fee” on Homebase don&apos;t charge one.</p>
      </form>
      <div className="space-y-3 lg:sticky lg:top-20 lg:self-start" aria-live="polite">
        <Result label="Needed to move in" value={r.initialKobo} hint="Rent + deposit + service charge + one-off costs + moving" big />
        <Result label="Housing cost per year" value={r.annualHousingKobo} hint="Rent + service charge + 12 months of utilities" />
        <Result label="Monthly equivalent" value={r.monthlyEquivalentKobo} hint="Yearly housing cost ÷ 12" />
        <a href="/tools/true-cost-calculator" className="block rounded-2xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-800 hover:bg-emerald-100">Add your commute with the true cost calculator →</a>
      </div>
    </div>
  );
}

function Result({ label, value, hint, big }: { label: string; value: number; hint: string; big?: boolean }) {
  return (
    <div className={big ? "rounded-2xl bg-ink-900 p-5 text-white" : "rounded-2xl border border-cream-300 bg-white p-5"}>
      <p className={big ? "text-sm text-ink-300" : "text-sm text-ink-600"}>{label}</p>
      <p className={`tabular mt-1 font-extrabold tracking-tight ${big ? "text-3xl" : "text-2xl text-ink-900"}`}>{formatKobo(value).replace(/\.00$/, "")}</p>
      <p className={big ? "mt-1 text-xs text-ink-300" : "mt-1 text-xs text-ink-500"}>{hint}</p>
    </div>
  );
}
