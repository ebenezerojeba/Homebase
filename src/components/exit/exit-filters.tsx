import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LAGOS_LGAS } from "@/lib/lagos";
import { CATEGORY_LABELS, FACILITY_LABELS, LISTING_CATEGORIES, LISTING_FACILITIES } from "@/lib/marketplace";

const ctl = "block h-11 w-full rounded-xl border border-cream-300 bg-white px-3 text-sm text-ink-900 focus:border-emerald-600 focus:outline-none focus:ring-3 focus:ring-emerald-600/15";
const lab = "mb-1 block text-xs font-semibold text-ink-600";

/** GET form: works without JavaScript and every search has a shareable address. */
export function ExitFilters({ sp, neighbourhoods }: { sp: Record<string, string>; neighbourhoods: string[] }) {
  const v = (k: string) => sp[k] ?? "";
  const amenities = new Set(v("amenities").split(",").filter(Boolean));
  const more = Boolean(sp.min || sp.by || sp.neighbourhood || amenities.size);
  return (
    <form method="get" action="/exit-connect" aria-label="Search upcoming vacancies" className="border-y border-cream-300 bg-white sm:rounded-2xl sm:border">
      {sp.category ? <input type="hidden" name="category" value={sp.category} /> : null}
      <div className="grid grid-cols-2 gap-3 p-4 lg:grid-cols-[1.6fr_1fr_1fr_1fr_1fr_auto] lg:items-end">
        <label className="col-span-2 lg:col-span-1"><span className={lab}>Search</span>
          <input name="q" defaultValue={v("q")} list="exit-areas" placeholder="Area or keyword" className={ctl} />
          <datalist id="exit-areas">{neighbourhoods.map((n) => <option key={n} value={n} />)}</datalist>
        </label>
        <label><span className={lab}>LGA</span>
          <select name="lga" defaultValue={v("lga")} className={ctl}><option value="">All of Lagos</option>{LAGOS_LGAS.map((l) => <option key={l}>{l}</option>)}</select>
        </label>
        <label><span className={lab}>Type</span>
          <select name="type" defaultValue={v("type")} className={ctl}><option value="">Any type</option>{LISTING_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}</select>
        </label>
        <label><span className={lab}>Max rent / yr (₦)</span><input name="max" inputMode="numeric" pattern="[0-9]*" defaultValue={v("max")} placeholder="No max" className={ctl} /></label>
        <label><span className={lab}>Sort by</span>
          <select name="sort" defaultValue={v("sort") || "newest"} className={ctl}>
            <option value="newest">Newest</option>
            <option value="earliest">Free soonest</option>
            <option value="price_low">Lowest rent</option>
            <option value="price_high">Highest rent</option>
          </select>
        </label>
        <Button type="submit" size="lg" className="col-span-2 h-11 lg:col-span-1">Search</Button>
      </div>
      <details open={more} className="border-t border-cream-300">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-semibold text-ink-800 hover:bg-cream-50"><SlidersHorizontal className="size-4" aria-hidden /> More filters <span className="font-normal text-ink-500">move-in date, approval, amenities</span></summary>
        <div className="grid gap-x-4 gap-y-5 px-4 pb-5 pt-2 sm:grid-cols-2 lg:grid-cols-4">
          <label><span className={lab}>When</span>
            <select name="availability" defaultValue={v("availability")} className={ctl}><option value="">Any time</option><option value="upcoming">Not empty yet</option><option value="now">Available now</option></select>
          </label>
          <label><span className={lab}>Free by</span><input type="date" name="by" defaultValue={v("by")} className={ctl} /></label>
          <label><span className={lab}>Neighbourhood</span><input name="neighbourhood" defaultValue={v("neighbourhood")} list="exit-areas" placeholder="e.g. Yaba" className={ctl} /></label>
          <label><span className={lab}>Min rent / yr (₦)</span><input name="min" inputMode="numeric" pattern="[0-9]*" defaultValue={v("min")} placeholder="0" className={ctl} /></label>
          <div className="flex flex-wrap gap-x-6 text-sm font-medium text-ink-800 sm:col-span-2 lg:col-span-4">
            <label className="inline-flex h-11 items-center gap-2"><input type="checkbox" name="approved" value="1" defaultChecked={sp.approved === "1"} className="size-4 accent-emerald-700" /> Verified landlord approval</label>
            <label className="inline-flex h-11 items-center gap-2"><input type="checkbox" name="no_fee" value="1" defaultChecked={sp.no_fee === "1"} className="size-4 accent-emerald-700" /> No agency fee</label>
          </div>
          <fieldset className="sm:col-span-2 lg:col-span-4">
            <legend className={lab}>Amenities</legend>
            <div className="flex flex-wrap gap-2">
              {LISTING_FACILITIES.map((f) => (
                <label key={f} className="inline-flex cursor-pointer items-center rounded-xl border border-cream-300 bg-white px-3 py-2 text-sm font-semibold text-ink-700 has-[:checked]:border-emerald-600 has-[:checked]:bg-emerald-50 has-[:checked]:text-emerald-800 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-emerald-600">
                  <input type="checkbox" name="amenity" value={f} defaultChecked={amenities.has(f)} className="sr-only" /> {FACILITY_LABELS[f]}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      </details>
    </form>
  );
}
