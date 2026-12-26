"use client";

import { useState } from "react";
import { formatKobo } from "@/lib/money";

const n = (k: number) => formatKobo(k).replace(/\.00$/, "");

/** What this home costs per month over the first year, alone or shared. Uses only the listing's own figures. */
export function CostPlanner({ annualRentKobo, oneOffKobo, maxPeople = 6 }: { annualRentKobo: number; oneOffKobo: number; maxPeople?: number }) {
  const [people, setPeople] = useState(1);
  const firstYear = annualRentKobo + oneOffKobo;
  const per = (k: number) => Math.round(k / people / 100) * 100;
  return (
    <div className="mt-6 border-t border-ink-900/15 pt-5">
      <h3 className="font-bold text-ink-900">Plan the first year</h3>
      <label className="mt-3 block text-sm text-ink-700">
        Sharing the cost between <strong className="tabular text-ink-900">{people} {people === 1 ? "person" : "people"}</strong>
        <input type="range" min={1} max={Math.max(2, maxPeople)} value={people} onChange={(e) => setPeople(Number(e.target.value))} className="mt-2 block w-full accent-emerald-700" />
      </label>
      <dl className="mt-3 grid grid-cols-2 gap-4" aria-live="polite">
        <div><dt className="text-sm text-ink-600">First year{people > 1 ? ", each" : ""}</dt><dd className="tabular display text-2xl font-bold text-ink-900">{n(per(firstYear))}</dd></div>
        <div><dt className="text-sm text-ink-600">Save each month{people > 1 ? ", each" : ""}</dt><dd className="tabular display text-2xl font-bold text-ink-900">{n(per(firstYear / 12))}</dd></div>
      </dl>
      <p className="mt-2 text-sm text-ink-600">Rent for a year plus the one-off charges above. Electricity, water and transport aren&apos;t included.</p>
    </div>
  );
}
