"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { buttonClass } from "@/components/ui/button";
import { cn } from "@/lib/cn";

const RENTS = [300_000, 500_000, 700_000, 900_000, 1_200_000, 1_500_000, 2_000_000, 2_500_000, 3_000_000, 4_000_000, 5_000_000, 7_000_000, 10_000_000];
const RENT_BUNDLES = 20;
const naira = (n: number) => `₦${Math.round(n).toLocaleString("en-NG")}`;

/**
 * The value proposition as something you do: set the rent and the fee you were quoted, take the agent out,
 * and the fee comes back to you. One bundle is a twentieth of the year's rent, so the stacks are to scale.
 */
export function TakeOutMiddle() {
  const id = useId();
  const [rentAt, setRentAt] = useState(4);
  const [percent, setPercent] = useState(10);
  const [direct, setDirect] = useState(false);
  const rent = RENTS[rentAt]!;
  const fee = (rent * percent) / 100;
  const feeBundles = Math.round((percent / 100) * RENT_BUNDLES);
  const weeks = Math.round((percent / 100) * 52);

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_1.25fr] lg:items-center lg:gap-16">
      <div>
        <h2 id="middle" className="text-3xl font-bold leading-[1.05] tracking-[-0.015em] text-ink-900 sm:text-[2.75rem]">Take out the middle and keep the difference</h2>
        <p className="mt-4 max-w-prose text-lg text-ink-700">Put in the rent and the agent&apos;s fee you were quoted. Then see what changes when you deal with the landlord yourself.</p>

        <div className="mt-8 max-w-md space-y-6">
          <div>
            <label htmlFor={`${id}-rent`} className="flex items-baseline justify-between gap-4 text-ink-700">Rent for a year <output className="tabular display text-2xl font-bold text-ink-900">{naira(rent)}</output></label>
            <input id={`${id}-rent`} type="range" min={0} max={RENTS.length - 1} value={rentAt} onChange={(e) => setRentAt(Number(e.target.value))} aria-valuetext={naira(rent)} className="range mt-2" />
          </div>
          <div>
            <label htmlFor={`${id}-fee`} className="flex items-baseline justify-between gap-4 text-ink-700">Agent&apos;s fee you were quoted <output className="tabular display text-2xl font-bold text-ink-900">{percent}%</output></label>
            <input id={`${id}-fee`} type="range" min={5} max={20} step={5} value={percent} onChange={(e) => setPercent(Number(e.target.value))} aria-valuetext={`${percent} percent`} className="range mt-2" />
            <p className="mt-1 text-sm text-ink-600">10% is only our starting example. Use your own quote.</p>
          </div>
        </div>
      </div>

      <div className="rounded-3xl bg-lagoon-100 p-5 sm:p-8" data-direct={direct}>
        <div className="mid relative" aria-hidden>
          <div className="grid grid-cols-3 items-end gap-3 text-center">
            <Person label="You" />
            <Person label="Agent" agent />
            <Person label="Landlord" />
          </div>
          <div className="relative mt-3 h-28 border-b-2 border-ink-900">
            {/* The year's rent goes to the landlord either way. */}
            <div className="absolute bottom-0 left-2/3 flex w-1/3 flex-wrap-reverse content-start justify-center gap-[3px] px-1">
              {Array.from({ length: RENT_BUNDLES }, (_, i) => <i key={i} className="bundle bg-emerald-700" />)}
            </div>
            {/* The fee sits with the agent until the agent is taken out. */}
            <div className="mid-fee absolute bottom-0 left-1/3 flex w-1/3 flex-wrap-reverse content-start justify-center gap-[3px] px-1">
              {Array.from({ length: 4 }, (_, i) => <i key={i} className="bundle" data-on={i < feeBundles} style={{ transitionDelay: `${i * 70}ms` }} />)}
            </div>
          </div>
        </div>

        <div className="mt-6 grid gap-5 sm:grid-cols-[1fr_auto] sm:items-end">
          <div aria-live="polite">
            <p className="text-ink-700">{direct ? "Stays in your pocket" : "Paid to the agent, on top of the rent"}</p>
            <p className={cn("tabular display text-5xl font-bold tracking-[-0.02em] sm:text-6xl", direct ? "text-emerald-700" : "text-ink-900")}>{naira(fee)}</p>
            <p className="mt-1 text-ink-700">{direct ? "You pay the landlord" : "You pay"} <strong className="tabular text-ink-900">{naira(direct ? rent : rent + fee)}</strong>{direct ? `. The fee was worth ${weeks} week${weeks === 1 ? "" : "s"} of rent.` : " before any deposit or service charge."}</p>
          </div>
          <button type="button" aria-pressed={direct} onClick={() => setDirect((d) => !d)} className={buttonClass(direct ? "outline" : "primary", "lg", "w-full sm:w-auto")}>{direct ? "Put the agent back" : "Take the agent out"}</button>
        </div>
        <p className="mt-6 border-t border-ink-900/15 pt-4 text-sm text-ink-700">Homes marked “No agency fee” charge you nothing for an agent. A landlord may still ask for a deposit, service charge or legal fee, and every one is on the listing. <Link href="/homes?no_agency_fee=true" className="font-semibold text-emerald-700 underline underline-offset-4">See homes with no agency fee</Link></p>
      </div>
    </div>
  );
}

function Person({ label, agent }: { label: string; agent?: boolean }) {
  return (
    <span className={cn("flex flex-col items-center gap-1 text-sm font-bold text-ink-900", agent && "mid-agent")}>
      <svg viewBox="0 0 48 44" className="h-11 w-12"><circle cx="24" cy="12" r="9" fill={agent ? "#a33a2b" : "#0b1f3a"} /><path d="M6 44c0-13 8-20 18-20s18 7 18 20z" fill={agent ? "#a33a2b" : "#0b1f3a"} /></svg>
      {label}
    </span>
  );
}
