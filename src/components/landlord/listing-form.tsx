"use client";

import { Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ApiError, api } from "@/lib/api-client";
import { CATEGORY_LABELS, CATEGORY_PROFILE, FACILITY_GROUPS, FACILITY_LABELS, LISTING_CATEGORIES, type ListingCategory } from "@/lib/marketplace";
import { LAGOS_LGAS } from "@/lib/lagos";
import { formatKobo } from "@/lib/money";
import { LAUNCH_STATES, LAUNCH_AREA_LABEL } from "@/lib/launch";
import { moveInBreakdown } from "@/lib/pricing";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";

const ctl = "mt-1 h-11 w-full rounded-xl border border-cream-300 bg-white px-3 text-sm font-normal text-ink-900 focus:border-emerald-600 focus:outline-none focus:ring-3 focus:ring-emerald-600/15";
const lbl = "block text-sm font-medium text-ink-800";
const n = (s: string) => Number(String(s).replace(/[^0-9]/g, "")) || 0;
const optN = (s: string) => (String(s).trim() === "" ? null : n(s));

type Charge = { label: string; amount: string; recurrence: "once" | "annual" | "monthly" };
export interface ListingFormValues {
  listingType: "direct_landlord" | "authorised_representative";
  relationship: string;
  ownerName: string;
  title: string;
  description: string;
  category: string;
  state: string;
  city: string;
  lga: string;
  neighbourhood: string;
  line1: string;
  lat: string;
  lng: string;
  commuteZoneId: string;
  bedrooms: string;
  bathrooms: string;
  toilets: string;
  furnishing: string;
  accommodation: string;
  facilities: string[];
  rentPeriod: "annual" | "quarterly" | "monthly" | "nightly";
  rent: string;
  negotiable: boolean;
  upfrontMonths: string;
  caution: string;
  serviceCharge: string;
  electricity: string;
  water: string;
  agencyFee: string;
  legalFee: string;
  otherCharges: Charge[];
  electricitySupply: string;
  electricityBand: string;
  waterSupply: string;
  roadAccess: string;
  utilityNotes: string;
  availableFrom: string;
  videoUrl: string;
  tourUrl: string;
}

export const EMPTY_LISTING: ListingFormValues = {
  listingType: "direct_landlord", relationship: "caretaker", ownerName: "", title: "", description: "", category: "two_bedroom",
  state: "Lagos", city: "", lga: "", neighbourhood: "", line1: "", lat: "", lng: "", commuteZoneId: "", bedrooms: "2", bathrooms: "2", toilets: "",
  furnishing: "unfurnished", accommodation: "private", facilities: [], rentPeriod: "annual", rent: "", negotiable: false, upfrontMonths: "1", caution: "",
  serviceCharge: "", electricity: "", water: "", agencyFee: "", legalFee: "", otherCharges: [], electricitySupply: "", electricityBand: "",
  waterSupply: "", roadAccess: "", utilityNotes: "", availableFrom: "", videoUrl: "", tourUrl: "",
};

/**
 * Listing form. `mode="admin"` is for Homebase staff: creating a listing for an existing landlord account
 * (needs the landlord's email and a note on where the information came from) or editing one (needs a note).
 */
export function ListingForm({ id, initial, zones, neighbourhoods = {}, mode = "landlord" }: { id?: string; initial?: ListingFormValues; zones: { id: string; name: string }[]; neighbourhoods?: Record<string, string[]>; mode?: "landlord" | "admin" }) {
  const [v, setV] = useState<ListingFormValues>(initial ?? EMPTY_LISTING);
  const [landlordEmail, setLandlordEmail] = useState("");
  const [adminNote, setAdminNote] = useState("");
  const profile = CATEGORY_PROFILE[v.category as ListingCategory];
  const fixedBedrooms = profile?.bedrooms;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string[]>>({});
  const router = useRouter();
  const toast = useToast();
  const set = <K extends keyof ListingFormValues>(k: K, val: ListingFormValues[K]) => setV((p) => ({ ...p, [k]: val }));
  const err = (k: string) => (fields[k]?.[0] ? <span className="mt-1 block text-xs font-medium text-rose-700">{fields[k]![0]}</span> : null);

  const preview = useMemo(
    () =>
      moveInBreakdown({
        rentPeriod: v.rentPeriod,
        rentKobo: n(v.rent) * 100,
        upfrontMonths: n(v.upfrontMonths) || 1,
        cautionDepositKobo: n(v.caution) * 100,
        serviceChargeAnnualKobo: n(v.serviceCharge) * 100,
        agencyFeeKobo: n(v.agencyFee) * 100,
        legalFeeKobo: n(v.legalFee) * 100,
        otherCharges: v.otherCharges.map((c) => ({ label: c.label || "Other charge", amountKobo: n(c.amount) * 100, recurrence: c.recurrence })),
      }),
    [v],
  );

  function body() {
    return {
      listingType: v.listingType,
      representative: v.listingType === "authorised_representative" ? { relationship: v.relationship, ownerName: v.ownerName.trim() || undefined } : undefined,
      title: v.title,
      description: v.description,
      category: v.category,
      address: { state: v.state, city: v.city.trim() || undefined, lga: v.lga, neighbourhood: v.neighbourhood.trim(), line1: v.line1.trim() || undefined },
      location: v.lat.trim() && v.lng.trim() ? { lat: Number(v.lat), lng: Number(v.lng) } : null,
      commuteZoneId: v.commuteZoneId || null,
      bedrooms: fixedBedrooms ?? n(v.bedrooms),
      bathrooms: n(v.bathrooms),
      toilets: optN(v.toilets),
      furnishing: v.furnishing,
      accommodation: v.accommodation,
      facilities: v.facilities,
      pricing: {
        rentPeriod: v.rentPeriod,
        rentNaira: n(v.rent),
        negotiable: v.negotiable,
        upfrontMonths: n(v.upfrontMonths) || 1,
        cautionDepositNaira: n(v.caution),
        serviceChargeAnnualNaira: n(v.serviceCharge),
        electricityMonthlyNaira: optN(v.electricity),
        waterMonthlyNaira: optN(v.water),
        agencyFeeNaira: v.listingType === "direct_landlord" ? 0 : n(v.agencyFee),
        legalFeeNaira: n(v.legalFee),
        otherCharges: v.otherCharges.filter((c) => c.label.trim() && n(c.amount) > 0).map((c) => ({ label: c.label.trim(), amountNaira: n(c.amount), recurrence: c.recurrence })),
      },
      utilitiesInfo: {
        electricity: v.electricitySupply || null,
        electricityBand: v.electricityBand || null,
        water: v.waterSupply || null,
        roadAccess: v.roadAccess || null,
        notes: v.utilityNotes.trim() || undefined,
      },
      availableFrom: v.availableFrom,
      videoUrl: v.videoUrl.trim() || null,
      tourUrl: v.tourUrl.trim() || null,
    };
  }

  return (
    <form
      className="space-y-6"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        setFields({});
        try {
          if (mode === "admin" && id) {
            await api(`/api/admin/listings/${id}`, { method: "PUT", body: { listing: body(), note: adminNote } });
            toast.success("Saved. The landlord has been told what changed.");
            router.refresh();
          } else if (mode === "admin") {
            const r = await api<{ listingId: string }>("/api/admin/listings", { body: { meta: { landlordEmail, sourceNote: adminNote }, listing: body() } });
            toast.success("Draft created for the landlord. Add photos and record checks next.");
            router.push(`/admin/listings/${r.listingId}`);
          } else if (id) {
            const r = await api<{ status: string }>(`/api/listings/${id}`, { method: "PUT", body: body() });
            toast.success(r.status === "pending_review" ? "Saved. Address changes need a quick review before going live again." : "Listing saved");
            router.refresh();
          } else {
            const r = await api<{ listingId: string }>("/api/listings", { body: body() });
            toast.success("Draft saved. Now add photos.");
            router.push(`/landlord/listings/${r.listingId}#photos`);
          }
        } catch (e2) {
          if (e2 instanceof ApiError && e2.details) {
            // Flatten nested paths like pricing.rentNaira → rentNaira for display.
            const flat: Record<string, string[]> = {};
            for (const [k2, val] of Object.entries(e2.details)) flat[k2.split(".").pop()!] = val;
            setFields(flat);
          }
          setError(e2 instanceof Error ? e2.message : "Couldn't save");
        } finally {
          setBusy(false);
        }
      }}
    >
      {mode === "admin" ? (
        <Section title={id ? "Why you're editing" : "Landlord and source"}>
          {!id ? (
            <label className={lbl}>Landlord&apos;s Homebase account email
              <input type="email" value={landlordEmail} onChange={(e) => setLandlordEmail(e.target.value)} required className={ctl} />
              <span className="mt-1 block text-xs font-normal text-ink-500">The listing is created as this landlord&apos;s draft. If they don&apos;t have an account, ask them to sign up first. Never create accounts for people.</span>
              {err("landlordEmail")}
            </label>
          ) : null}
          <label className={lbl}>{id ? "What you changed and why (sent to the landlord)" : "How Homebase got this listing"}
            <textarea value={adminNote} onChange={(e) => setAdminNote(e.target.value)} rows={2} maxLength={1000} required className="mt-1 block w-full rounded-xl border border-cream-300 p-3 text-sm font-normal" placeholder={id ? "e.g. Corrected the service charge after a call with the landlord on 4 Nov" : "e.g. Landlord called our line on 4 Nov and sent details on WhatsApp; partner sheet from X Properties"} />
            {err("sourceNote")}{err("note")}
          </label>
        </Section>
      ) : null}

      <Section title="Who is listing">
        <div className="grid gap-3 sm:grid-cols-2">
          {([
            ["direct_landlord", "I own this property", "You're the landlord"],
            ["authorised_representative", "I'm authorised by the owner", "Caretaker, family member, manager or agent with written authority"],
          ] as const).map(([val, t, d]) => (
            <label key={val} className="flex cursor-pointer gap-3 rounded-xl border border-cream-300 p-3 text-sm has-[:checked]:border-emerald-600 has-[:checked]:bg-emerald-50">
              <input type="radio" name="listingType" checked={v.listingType === val} onChange={() => set("listingType", val)} className="mt-1 accent-emerald-700" />
              <span><span className="block font-semibold text-ink-900">{t}</span><span className="text-ink-600">{d}</span></span>
            </label>
          ))}
        </div>
        {v.listingType === "authorised_representative" ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={lbl}>Your relationship to the owner
              <select value={v.relationship} onChange={(e) => set("relationship", e.target.value)} className={ctl}>
                <option value="caretaker">Caretaker</option>
                <option value="family_member">Family member</option>
                <option value="property_manager">Property manager</option>
                <option value="agent">Agent</option>
              </select>
            </label>
            <label className={lbl}>Owner&apos;s name (private)<input value={v.ownerName} onChange={(e) => set("ownerName", e.target.value)} maxLength={120} className={ctl} /></label>
            <p className="text-xs text-ink-500 sm:col-span-2">You&apos;ll upload a letter of authority before publishing. It stays private — only Homebase reviewers can see it.</p>
          </div>
        ) : null}
        {err("representative")}
      </Section>

      <Section title="The property">
        <label className={lbl}>Title<input value={v.title} onChange={(e) => set("title", e.target.value)} maxLength={120} required placeholder="Bright 2-bedroom flat with prepaid meter, Yaba" className={ctl} />{err("title")}</label>
        <label className={lbl}>Description<textarea value={v.description} onChange={(e) => set("description", e.target.value)} rows={6} maxLength={5000} required className="mt-1 block w-full rounded-xl border border-cream-300 p-3 text-sm font-normal" placeholder="Rooms, condition, what's nearby, who it suits. Don't include phone numbers — renters contact you through Homebase." />{err("description")}</label>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className={lbl}>Type
            <select
              value={v.category}
              onChange={(e) => {
                const c = e.target.value as ListingCategory;
                const p = CATEGORY_PROFILE[c];
                setV((s) => ({ ...s, category: c, bedrooms: p.bedrooms != null ? String(p.bedrooms) : s.bedrooms, accommodation: p.shared ? "shared" : s.accommodation }));
              }}
              className={ctl}
            >
              {LISTING_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
            </select>
          </label>
          {profile?.residential !== false ? (
            <label className={lbl}>Bedrooms<input type="number" min={0} max={20} value={fixedBedrooms != null ? String(fixedBedrooms) : v.bedrooms} disabled={fixedBedrooms != null} onChange={(e) => set("bedrooms", e.target.value)} className={ctl} />{fixedBedrooms != null ? <span className="mt-1 block text-xs font-normal text-ink-500">Set by the property type</span> : null}{err("bedrooms")}</label>
          ) : null}
          <label className={lbl}>Bathrooms<input type="number" min={0} max={20} value={v.bathrooms} onChange={(e) => set("bathrooms", e.target.value)} className={ctl} /></label>
          <label className={lbl}>Toilets<input type="number" min={0} max={30} value={v.toilets} onChange={(e) => set("toilets", e.target.value)} placeholder="Leave blank if unsure" className={ctl} />{err("toilets")}</label>
          <label className={lbl}>Furnishing
            <select value={v.furnishing} onChange={(e) => set("furnishing", e.target.value)} className={ctl}><option value="unfurnished">Unfurnished</option><option value="semi_furnished">Semi-furnished</option><option value="furnished">Furnished</option></select>
          </label>
          <label className={lbl}>Private or shared
            <select value={v.accommodation} onChange={(e) => set("accommodation", e.target.value)} className={ctl}><option value="private">Private</option><option value="shared">Shared facilities</option></select>
          </label>
          <label className={lbl}>Available from<input type="date" value={v.availableFrom} onChange={(e) => set("availableFrom", e.target.value)} required className={ctl} />{err("availableFrom")}</label>
        </div>
        <fieldset className="space-y-3">
          <legend className="text-sm font-medium text-ink-800">Amenities</legend>
          <p className="text-xs text-ink-500">Tick only what this property actually has today. Renters will report anything that isn&apos;t true.</p>
          {FACILITY_GROUPS.map((g) => (
            <div key={g.title}>
              <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-ink-500">{g.title}</p>
              <div className="flex flex-wrap gap-2">
                {g.items.map((f) => (
                  <label key={f} className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-cream-300 bg-white px-3 py-1.5 text-xs font-semibold text-ink-700 has-[:checked]:border-emerald-600 has-[:checked]:bg-emerald-50 has-[:checked]:text-emerald-800">
                    <input type="checkbox" className="sr-only" checked={v.facilities.includes(f)} onChange={(e) => set("facilities", e.target.checked ? [...v.facilities, f] : v.facilities.filter((x) => x !== f))} />
                    {FACILITY_LABELS[f]}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </fieldset>
      </Section>

      <Section title="Location">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={lbl}>State<select value={v.state} onChange={(e) => set("state", e.target.value)} className={ctl}>{LAUNCH_STATES.map((s) => <option key={s}>{s}</option>)}</select><span className="mt-1 block text-xs font-normal text-ink-500">Homebase is open in {LAUNCH_AREA_LABEL} for now.</span>{err("state")}</label>
          <label className={lbl}>LGA
            <select value={v.lga} onChange={(e) => set("lga", e.target.value)} required className={ctl}>
              <option value="">Choose the LGA</option>
              {LAGOS_LGAS.map((l) => <option key={l}>{l}</option>)}
            </select>
            {err("lga")}
          </label>
          <label className={lbl}>Neighbourhood
            <input value={v.neighbourhood} onChange={(e) => set("neighbourhood", e.target.value)} required list="neighbourhood-options" placeholder={v.lga ? `e.g. ${(neighbourhoods[v.lga] ?? [])[0] ?? ""}` : "Choose the LGA first"} className={ctl} />
            <datalist id="neighbourhood-options">{(neighbourhoods[v.lga] ?? []).map((nb) => <option key={nb} value={nb} />)}</datalist>
            <span className="mt-1 block text-xs font-normal text-ink-500">Pick from the list or type it as locals say it.</span>
            {err("neighbourhood")}
          </label>
          <label className={`${lbl} sm:col-span-2`}>Street address (private)<input value={v.line1} onChange={(e) => set("line1", e.target.value)} maxLength={200} className={ctl} /><span className="mt-1 block text-xs font-normal text-ink-500">Only shown to renters after you confirm their inspection.</span></label>
          <label className={lbl}>Latitude (optional)<input inputMode="decimal" value={v.lat} onChange={(e) => set("lat", e.target.value)} placeholder="6.5095" className={ctl} /></label>
          <label className={lbl}>Longitude (optional)<input inputMode="decimal" value={v.lng} onChange={(e) => set("lng", e.target.value)} placeholder="3.3711" className={ctl} /></label>
          <p className="text-xs text-ink-500 sm:col-span-2">
            A map point powers the area map, nearby places and campus distances. Public pages show only an approximate area.{" "}
            <button type="button" className="font-semibold text-emerald-700 hover:underline" onClick={() => navigator.geolocation?.getCurrentPosition((p) => setV((s) => ({ ...s, lat: p.coords.latitude.toFixed(5), lng: p.coords.longitude.toFixed(5) })))}>Use my current location</button>
          </p>
          <label className={`${lbl} sm:col-span-2`}>Commute area
            <select value={v.commuteZoneId} onChange={(e) => set("commuteZoneId", e.target.value)} className={ctl}>
              <option value="">Not listed / not sure</option>
              {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
            </select>
            <span className="mt-1 block text-xs font-normal text-ink-500">Lets renters see their true monthly cost including commute.</span>
          </label>
        </div>
      </Section>

      <Section title="Rent and charges">
        <div className="grid gap-4 sm:grid-cols-3">
          <label className={lbl}>Rent (₦)<input inputMode="numeric" value={v.rent} onChange={(e) => set("rent", e.target.value)} required className={ctl} />{err("rentNaira")}</label>
          <label className={lbl}>Per
            <select value={v.rentPeriod} onChange={(e) => set("rentPeriod", e.target.value as ListingFormValues["rentPeriod"])} className={ctl}><option value="annual">Year</option><option value="quarterly">Quarter (3 months)</option><option value="monthly">Month</option><option value="nightly">Night (short-let)</option></select>
          </label>
          {v.rentPeriod === "monthly" || v.rentPeriod === "quarterly" ? <label className={lbl}>{v.rentPeriod === "monthly" ? "Months" : "Quarters"} paid upfront<input type="number" min={1} max={v.rentPeriod === "monthly" ? 24 : 8} value={v.upfrontMonths} onChange={(e) => set("upfrontMonths", e.target.value)} className={ctl} /></label> : <span />}
          <label className="flex items-center gap-2 text-sm font-medium text-ink-800 sm:col-span-3">
            <input type="checkbox" checked={v.negotiable} onChange={(e) => set("negotiable", e.target.checked)} className="size-4 accent-emerald-700" /> The rent is negotiable
          </label>
          <label className={lbl}>Caution deposit (₦)<input inputMode="numeric" value={v.caution} onChange={(e) => set("caution", e.target.value)} placeholder="0" className={ctl} /></label>
          <label className={lbl}>Service charge per year (₦)<input inputMode="numeric" value={v.serviceCharge} onChange={(e) => set("serviceCharge", e.target.value)} placeholder="0" className={ctl} /></label>
          <label className={lbl}>Legal / agreement fee (₦)<input inputMode="numeric" value={v.legalFee} onChange={(e) => set("legalFee", e.target.value)} placeholder="0" className={ctl} /></label>
          {v.listingType === "authorised_representative" ? (
            <label className={lbl}>Agency fee (₦)<input inputMode="numeric" value={v.agencyFee} onChange={(e) => set("agencyFee", e.target.value)} placeholder="0" className={ctl} /><span className="mt-1 block text-xs font-normal text-ink-500">Leave at 0 to earn the “No agency fee” badge.</span>{err("agencyFeeNaira")}</label>
          ) : null}
          <label className={lbl}>Electricity per month, typical (₦)<input inputMode="numeric" value={v.electricity} onChange={(e) => set("electricity", e.target.value)} placeholder="Leave blank if unsure" className={ctl} /></label>
          <label className={lbl}>Water per month, typical (₦)<input inputMode="numeric" value={v.water} onChange={(e) => set("water", e.target.value)} placeholder="Leave blank if unsure" className={ctl} /></label>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium text-ink-800">Other charges</p>
          {v.otherCharges.map((c, i) => (
            <div key={i} className="grid grid-cols-[1fr_120px_120px_auto] gap-2">
              <input aria-label="Charge name" value={c.label} onChange={(e) => set("otherCharges", v.otherCharges.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} placeholder="e.g. Waste disposal" maxLength={60} className="h-10 rounded-xl border border-cream-300 px-3 text-sm" />
              <input aria-label="Amount" inputMode="numeric" value={c.amount} onChange={(e) => set("otherCharges", v.otherCharges.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} placeholder="₦" className="h-10 rounded-xl border border-cream-300 px-3 text-sm" />
              <select aria-label="How often" value={c.recurrence} onChange={(e) => set("otherCharges", v.otherCharges.map((x, j) => (j === i ? { ...x, recurrence: e.target.value as Charge["recurrence"] } : x)))} className="h-10 rounded-xl border border-cream-300 bg-white px-2 text-sm"><option value="once">One-off</option><option value="annual">Yearly</option><option value="monthly">Monthly</option></select>
              <button type="button" aria-label="Remove charge" onClick={() => set("otherCharges", v.otherCharges.filter((_, j) => j !== i))} className="grid size-10 place-items-center rounded-xl text-ink-500 hover:bg-rose-50 hover:text-rose-700"><Trash2 className="size-4" /></button>
            </div>
          ))}
          {v.otherCharges.length < 10 ? <Button type="button" variant="ghost" size="sm" onClick={() => set("otherCharges", [...v.otherCharges, { label: "", amount: "", recurrence: "once" }])}><Plus className="size-4" aria-hidden /> Add a charge</Button> : null}
        </div>
        <div className="rounded-xl bg-cream-50 p-4 text-sm">
          <p className="font-bold text-ink-900">What renters will see</p>
          <dl className="mt-2 space-y-1">
            {preview.lines.map((l) => <div key={l.label} className="flex justify-between gap-4"><dt className="text-ink-700">{l.label}</dt><dd className="tabular font-semibold">{formatKobo(l.amountKobo)}</dd></div>)}
            <div className="flex justify-between gap-4 border-t border-cream-300 pt-1"><dt className="font-bold">Total to move in</dt><dd className="tabular font-extrabold">{formatKobo(preview.totalKobo)}</dd></div>
          </dl>
        </div>
      </Section>

      <Section title="Utilities and access">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={lbl}>Electricity supply
            <select value={v.electricitySupply} onChange={(e) => set("electricitySupply", e.target.value)} className={ctl}><option value="">Not stated</option><option value="prepaid_meter">Prepaid meter</option><option value="postpaid_meter">Postpaid meter</option><option value="shared_meter">Shared meter</option><option value="estate_supply">Estate supply</option><option value="none">None</option></select>
          </label>
          <label className={lbl}>Electricity band (as on the bill)
            <select value={v.electricityBand} onChange={(e) => set("electricityBand", e.target.value)} className={ctl}><option value="">Not sure</option>{["A", "B", "C", "D", "E"].map((b) => <option key={b} value={b}>Band {b}</option>)}</select>
          </label>
          <label className={lbl}>Water
            <select value={v.waterSupply} onChange={(e) => set("waterSupply", e.target.value)} className={ctl}><option value="">Not stated</option><option value="borehole">Borehole</option><option value="public_mains">Public mains</option><option value="well">Well</option><option value="water_vendor">Water vendor</option><option value="none">None</option></select>
          </label>
          <label className={lbl}>Road access
            <select value={v.roadAccess} onChange={(e) => set("roadAccess", e.target.value)} className={ctl}><option value="">Not stated</option><option value="tarred">Tarred</option><option value="untarred">Untarred</option><option value="seasonal">Difficult in rainy season</option></select>
          </label>
          <label className={`${lbl} sm:col-span-2`}>Notes<input value={v.utilityNotes} onChange={(e) => set("utilityNotes", e.target.value)} maxLength={500} className={ctl} /></label>
        </div>
      </Section>

      <Section title="Virtual viewing (optional)">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={lbl}>Video walkthrough link<input type="url" value={v.videoUrl} onChange={(e) => set("videoUrl", e.target.value)} placeholder="https://youtu.be/…" className={ctl} /><span className="mt-1 block text-xs font-normal text-ink-500">YouTube or Vimeo</span>{err("videoUrl")}</label>
          <label className={lbl}>360° tour link<input type="url" value={v.tourUrl} onChange={(e) => set("tourUrl", e.target.value)} placeholder="https://kuula.co/…" className={ctl} /><span className="mt-1 block text-xs font-normal text-ink-500">Matterport, Kuula, Momento360, Giraffe360 or Roundme</span>{err("tourUrl")}</label>
        </div>
      </Section>

      <FormError message={error} />
      <div className="sticky bottom-0 -mx-4 border-t border-cream-300 bg-cream-100/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
        <Button type="submit" size="lg" loading={busy}>{id ? "Save changes" : mode === "admin" ? "Create draft for landlord" : "Save draft and add photos"}</Button>
      </div>
    </form>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4 rounded-2xl border border-cream-300 bg-white p-5">
      <h2 className="font-bold text-ink-900">{title}</h2>
      {children}
    </section>
  );
}
