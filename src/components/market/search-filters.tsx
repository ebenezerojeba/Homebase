import Link from "next/link";
import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CATEGORY_LABELS, FACILITY_LABELS, LISTING_CATEGORIES, LISTING_FACILITIES } from "@/lib/marketplace";
import { LAUNCH_STATES } from "@/lib/launch";
import { LAGOS_LGAS } from "@/lib/lagos";
import { IncomeControl } from "./income-control";

const ctl = "block h-11 w-full rounded-xl border border-cream-300 bg-white px-3 text-sm text-ink-900 focus:border-emerald-600 focus:outline-none focus:ring-3 focus:ring-emerald-600/15";

export interface FilterOptions {
  zones: { id: string; name: string }[];
  workplaces: { id: string; name: string; zoneId: string }[];
  institutions: { slug: string; shortName: string; name: string }[];
  signedIn: boolean;
  hasIncome: boolean;
  neighbourhoods?: string[];
  action?: string;
  hidden?: Record<string, string>;
}

/** Native GET form: works without JavaScript, every filter lands in the URL (shareable), income never does. */
export function SearchFilters({ sp, o }: { sp: Record<string, string>; o: FilterOptions }) {
  const v = (k: string) => sp[k] ?? "";
  const facilities = new Set((sp.facilities ?? "").split(",").filter(Boolean));
  const moreOpen = Boolean(sp.facilities || sp.furnishing || sp.accommodation || sp.bathrooms || sp.listing_type || sp.workplace_zone_id || sp.institution || sp.bedrooms || sp.min_price);
  return (
    <form method="get" action={o.action ?? "/homes"} className="border-y border-cream-300 bg-white sm:rounded-2xl sm:border" aria-label="Search filters">
      {Object.entries(o.hidden ?? {}).map(([k, val]) => <input key={k} type="hidden" name={k} value={val} />)}
      <div className="grid grid-cols-2 gap-3 p-4 lg:grid-cols-[1.6fr_1fr_1fr_1fr_1fr_auto] lg:items-end">
        <label className="col-span-2 lg:col-span-1">
          <span className="mb-1 block text-xs font-semibold text-ink-600">Search</span>
          <input name="q" defaultValue={v("q")} placeholder="Area, street, keyword" list="filter-neighbourhoods" className={ctl} />
        </label>
        {LAUNCH_STATES.length > 1 ? (
          <label>
            <span className="mb-1 block text-xs font-semibold text-ink-600">State</span>
            <select name="state" defaultValue={v("state")} className={ctl}>
              <option value="">Any state</option>
              {LAUNCH_STATES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
        ) : null}
        <label>
          <span className="mb-1 block text-xs font-semibold text-ink-600">LGA</span>
          <select name="lga" defaultValue={v("lga")} className={ctl}>
            <option value="">All of Lagos</option>
            {LAGOS_LGAS.map((l) => <option key={l}>{l}</option>)}
          </select>
        </label>
        {v("city") ? <input type="hidden" name="city" value={v("city")} /> : null}
        <label>
          <span className="mb-1 block text-xs font-semibold text-ink-600">Type</span>
          <select name="category" defaultValue={v("category")} className={ctl}>
            <option value="">Any type</option>
            {LISTING_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
          </select>
        </label>
        <label>
          <span className="mb-1 block text-xs font-semibold text-ink-600">Max rent / yr (₦)</span>
          <input name="max_price" inputMode="numeric" pattern="[0-9]*" defaultValue={v("max_price")} placeholder="No max" className={ctl} />
        </label>
        <label>
          <span className="mb-1 block text-xs font-semibold text-ink-600">Sort by</span>
          <select name="sort" defaultValue={v("sort") || "relevance"} className={ctl}>
            <option value="relevance">Best match</option>
            <option value="newest">Recently added</option>
            <option value="updated">Recently updated</option>
            <option value="price_asc">Lowest price</option>
            <option value="price_desc">Highest price</option>
            <option value="true_cost">Lowest true monthly cost</option>
          </select>
        </label>
        <Button type="submit" size="lg" className="col-span-2 h-11 lg:col-span-1">Search homes</Button>
      </div>

      <details open={moreOpen} className="group border-t border-cream-300">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-semibold text-ink-800 hover:bg-cream-50">
          <SlidersHorizontal className="size-4" aria-hidden /> More filters <span className="font-normal text-ink-500">bedrooms, furnishing, amenities, campus, commute</span>
        </summary>
        <div className="grid gap-x-4 gap-y-5 px-4 pb-5 pt-2 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm font-medium text-ink-800 sm:col-span-2 lg:col-span-4">
          {([["no_agency_fee", "No agency fee"], ["verified", "Verified (all checks)"], ["available_now", "Available now"], ["student_friendly", "Student-friendly"]] as const).map(([k, l]) => (
            <label key={k} className="inline-flex h-11 items-center gap-2">
              <input type="checkbox" name={k} value="true" defaultChecked={sp[k] === "true"} className="size-4 accent-emerald-700" /> {l}
            </label>
          ))}
        </div>
        <label>
          <span className="mb-1 block text-xs font-semibold text-ink-600">Neighbourhood</span>
          <input name="neighbourhood" defaultValue={v("neighbourhood")} placeholder="e.g. Yaba" list="filter-neighbourhoods" className={ctl} />
          <datalist id="filter-neighbourhoods">{(o.neighbourhoods ?? []).map((n) => <option key={n} value={n} />)}</datalist>
        </label>
        <label>
          <span className="mb-1 block text-xs font-semibold text-ink-600">Bedrooms</span>
          <select name="bedrooms" defaultValue={v("bedrooms")} className={ctl}>
            <option value="">Any</option>
            {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}+</option>)}
          </select>
        </label>
        <label>
          <span className="mb-1 block text-xs font-semibold text-ink-600">Min rent / yr (₦)</span>
          <input name="min_price" inputMode="numeric" pattern="[0-9]*" defaultValue={v("min_price")} placeholder="0" className={ctl} />
        </label>

          <label className="lg:col-span-2">
            <span className="mb-1 block text-xs font-semibold text-ink-600">Workplace (for true cost)</span>
            <select name="workplace_zone_id" defaultValue={v("workplace_zone_id")} className={ctl}>
              <option value="">Not set</option>
              <optgroup label="Workplaces">
                {o.workplaces.map((w) => <option key={w.id} value={w.zoneId}>{w.name}</option>)}
              </optgroup>
              <optgroup label="Areas">
                {o.zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
              </optgroup>
            </select>
          </label>
          <label>
            <span className="mb-1 block text-xs font-semibold text-ink-600">Max commute (one way)</span>
            <select name="max_commute_minutes" defaultValue={v("max_commute_minutes")} className={ctl}>
              <option value="">Any</option>
              {[30, 45, 60, 75, 90, 120].map((m) => <option key={m} value={m}>{m} min</option>)}
            </select>
          </label>
          <label>
            <span className="mb-1 block text-xs font-semibold text-ink-600">Max rent + commute (% of income)</span>
            <select name="max_true_cost_pct" defaultValue={v("max_true_cost_pct")} className={ctl} disabled={!o.hasIncome} aria-describedby="pct-help">
              <option value="">Any</option>
              {[30, 35, 40, 45, 50].map((p) => <option key={p} value={p}>{p}%</option>)}
            </select>
            <span id="pct-help" className="mt-1 block text-xs text-ink-500">{o.hasIncome ? "Uses your private income" : "Add your income below to use this"}</span>
          </label>
          <label>
            <span className="mb-1 block text-xs font-semibold text-ink-600">Near campus</span>
            <select name="institution" defaultValue={v("institution")} className={ctl}>
              <option value="">Any</option>
              {o.institutions.map((i) => <option key={i.slug} value={i.slug}>{i.shortName}</option>)}
            </select>
          </label>
          <label>
            <span className="mb-1 block text-xs font-semibold text-ink-600">Distance from campus</span>
            <select name="distance_km" defaultValue={v("distance_km")} className={ctl}>
              <option value="">Nearby (5 km)</option>
              {[1, 2, 3, 5, 10].map((d) => <option key={d} value={d}>Within {d} km</option>)}
            </select>
          </label>
          <label>
            <span className="mb-1 block text-xs font-semibold text-ink-600">Bathrooms</span>
            <select name="bathrooms" defaultValue={v("bathrooms")} className={ctl}>
              <option value="">Any</option>
              {[1, 2, 3].map((n) => <option key={n} value={n}>{n}+</option>)}
            </select>
          </label>
          <label>
            <span className="mb-1 block text-xs font-semibold text-ink-600">Furnishing</span>
            <select name="furnishing" defaultValue={v("furnishing")} className={ctl}>
              <option value="">Any</option>
              <option value="furnished">Furnished</option>
              <option value="semi_furnished">Semi-furnished</option>
              <option value="unfurnished">Unfurnished</option>
            </select>
          </label>
          <label>
            <span className="mb-1 block text-xs font-semibold text-ink-600">Private or shared</span>
            <select name="accommodation" defaultValue={v("accommodation")} className={ctl}>
              <option value="">Either</option>
              <option value="private">Private</option>
              <option value="shared">Shared</option>
            </select>
          </label>
          <label>
            <span className="mb-1 block text-xs font-semibold text-ink-600">Listed by</span>
            <select name="listing_type" defaultValue={v("listing_type")} className={ctl}>
              <option value="">Anyone</option>
              <option value="direct_landlord">Landlord directly</option>
              <option value="authorised_representative">Authorised representative</option>
            </select>
          </label>
          <fieldset className="sm:col-span-2 lg:col-span-4">
            <legend className="mb-1 text-xs font-semibold text-ink-600">Facilities</legend>
            <FacilityPicker selected={facilities} />
          </fieldset>
        </div>
      </details>
      {v("view") ? <input type="hidden" name="view" value={v("view")} /> : null}
      <div className="border-t border-cream-300 px-4 py-3">
      {o.signedIn ? <IncomeControl hasIncome={o.hasIncome} /> : <p className="text-sm text-ink-600"><Link href="/login?next=/homes" className="font-semibold text-emerald-700 hover:underline">Sign in</Link> to filter by affordability. Your income stays private and is never shown to landlords.</p>}
      </div>
    </form>
  );
}

/** Each ticked facility is sent as a repeated `facility` param; the page merges them. */
function FacilityPicker({ selected }: { selected: Set<string> }) {
  return (
    <div className="flex flex-wrap gap-2">
      {LISTING_FACILITIES.map((f) => (
        <label key={f} className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-cream-300 bg-white px-3 py-2 text-sm font-semibold text-ink-700 has-[:checked]:border-emerald-600 has-[:checked]:bg-emerald-50 has-[:checked]:text-emerald-800 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-emerald-600">
          <input type="checkbox" name="facility" value={f} defaultChecked={selected.has(f)} className="sr-only" data-facility />
          {FACILITY_LABELS[f]}
        </label>
      ))}
    </div>
  );
}
