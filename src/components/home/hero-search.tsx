import { Search } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { CATEGORY_LABELS, LISTING_CATEGORIES } from "@/lib/marketplace";

const BUDGETS = [500_000, 1_000_000, 1_500_000, 2_500_000, 4_000_000, 7_000_000, 15_000_000];
const field = "h-12 w-full bg-transparent text-base font-semibold text-ink-900 placeholder:font-normal placeholder:text-ink-500 focus:outline-none";
const cell = "block px-4 pt-2.5 focus-within:bg-emerald-50";
const lab = "block text-sm text-ink-600";

/** Plain GET form, so search works before (or without) JavaScript. */
export function HeroSearch({ neighbourhoods }: { neighbourhoods: string[] }) {
  return (
    <form action="/homes" method="get" role="search" aria-label="Find a home" className="overflow-hidden rounded-2xl border-2 border-ink-900 bg-white">
      <label className={`${cell} border-b border-cream-300`}>
        <span className={lab}>Where do you want to live?</span>
        <input name="q" list="hero-areas" autoComplete="off" placeholder="Yaba, Surulere, Lekki Phase 1" className={field} />
        <datalist id="hero-areas">{neighbourhoods.map((n) => <option key={n} value={n} />)}</datalist>
      </label>
      <div className="grid grid-cols-2 sm:grid-cols-[1.1fr_1.1fr_1fr]">
        <label className={`${cell} border-b border-r border-cream-300`}>
          <span className={lab}>Type of home</span>
          <select name="category" defaultValue="" className={field}>
            <option value="">Any type</option>
            {LISTING_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
          </select>
        </label>
        <label className={`${cell} border-b border-cream-300 sm:border-r`}>
          <span className={lab}>Rent up to</span>
          <select name="max_price" defaultValue="" className={field}>
            <option value="">Any budget</option>
            {BUDGETS.map((b) => <option key={b} value={b}>₦{b.toLocaleString("en-NG")}</option>)}
          </select>
        </label>
        <label className={`${cell} col-span-2 border-b border-cream-300 sm:col-span-1`}>
          <span className={lab}>When</span>
          <select name="when" defaultValue="" className={field}>
            <option value="">Any time</option>
            <option value="now">Available now</option>
            <option value="upcoming">Free soon</option>
          </select>
        </label>
      </div>
      <div className="p-2"><button className={buttonClass("primary", "lg", "w-full")}><Search className="size-5" aria-hidden /> Search homes</button></div>
    </form>
  );
}
