"use client";

import { Check, Plus, X } from "lucide-react";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, FormError, Input, MoneyInput, Select, Textarea } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { ApiError, api } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { EXIT_MAX_VIDEOS, EXIT_ROOM_LABELS, EXIT_ROOM_TYPES, ROOMMATE_PREFERENCES, SHARED_SPACES, WEEKDAYS, exitCostBreakdown, type AgencyFeeParty, type AvailabilityWindow, type ExitListingType } from "@/lib/exit-connect";
import { LAGOS_LGAS } from "@/lib/lagos";
import { CATEGORY_LABELS, FACILITY_GROUPS, FACILITY_LABELS, LISTING_CATEGORIES, type ListingFacility } from "@/lib/marketplace";
import { formatKobo } from "@/lib/money";
import { DURATION, EASE_OUT } from "@/lib/motion";

export interface Prefill { tenancyId: string; name: string; line1: string; lga: string; neighbourhood: string; endDate: string }
type Fee = number | null;
export interface WizardValues {
  type: ExitListingType;
  tenancyId: string;
  category: string;
  title: string;
  description: string;
  lga: string;
  neighbourhood: string;
  line1: string;
  bedrooms: string;
  bathrooms: string;
  furnishing: string;
  amenities: string[];
  neighbourhoodNotes: string;
  rent: Fee;
  rentPeriod: "annual" | "monthly";
  caution: Fee;
  service: Fee;
  agreement: Fee;
  legal: Fee;
  agencyFee: Fee;
  agencyFeeParty: AgencyFeeParty;
  noAgencyFeeConfirmed: boolean;
  thirdPartyName: string;
  otherCharges: { label: string; kobo: Fee }[];
  moveOutDate: string;
  availableFrom: string;
  roomType: string;
  currentOccupants: string;
  maxOccupants: string;
  sharedSpaces: string[];
  houseRules: string;
  preferences: string[];
  reasonForLeaving: string;
  landlordInformed: boolean;
  videoUrls: string[];
  windows: AvailabilityWindow[];
}

export const EMPTY: WizardValues = {
  type: "upcoming_vacancy", tenancyId: "", category: "", title: "", description: "", lga: "", neighbourhood: "", line1: "", bedrooms: "", bathrooms: "", furnishing: "unfurnished", amenities: [], neighbourhoodNotes: "",
  rent: null, rentPeriod: "annual", caution: null, service: null, agreement: null, legal: null, agencyFee: null, agencyFeeParty: "none", noAgencyFeeConfirmed: false, thirdPartyName: "", otherCharges: [],
  moveOutDate: "", availableFrom: "", roomType: "private_room", currentOccupants: "", maxOccupants: "", sharedSpaces: [], houseRules: "", preferences: [], reasonForLeaving: "", landlordInformed: false, videoUrls: [], windows: [],
};

const STEPS = [
  { key: "place", title: "The place", fields: ["type", "tenancyId", "address", "category", "bedrooms", "bathrooms"] },
  { key: "details", title: "What it's like", fields: ["title", "description", "furnishing", "amenities", "neighbourhoodNotes", "room", "videoUrls"] },
  { key: "rent", title: "Rent and charges", fields: ["pricing"] },
  { key: "dates", title: "Dates and visits", fields: ["moveOutDate", "availableFrom", "inspectionWindows", "reasonForLeaving", "landlordInformed"] },
] as const;
/** These two happen on the listing's own page, once there is a draft to attach them to. */
const LATER = ["Photos", "Landlord approval"];

const naira = (k: Fee) => Math.round((k ?? 0) / 100);
const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);
const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

function toInput(v: WizardValues) {
  return {
    type: v.type,
    tenancyId: v.tenancyId || undefined,
    category: v.category,
    title: v.title,
    description: v.description,
    address: { state: "Lagos", lga: v.lga, neighbourhood: v.neighbourhood, line1: v.line1 },
    bedrooms: Number(v.bedrooms),
    bathrooms: Number(v.bathrooms),
    furnishing: v.furnishing,
    amenities: v.amenities,
    neighbourhoodNotes: v.neighbourhoodNotes || undefined,
    pricing: {
      rentNaira: naira(v.rent),
      rentPeriod: v.rentPeriod,
      cautionFeeNaira: naira(v.caution),
      serviceChargeNaira: naira(v.service),
      agreementFeeNaira: naira(v.agreement),
      legalFeeNaira: naira(v.legal),
      agencyFeeNaira: v.agencyFeeParty === "none" ? 0 : naira(v.agencyFee),
      agencyFeeParty: v.agencyFeeParty,
      noAgencyFeeConfirmed: v.agencyFeeParty === "none" && v.noAgencyFeeConfirmed,
      thirdPartyName: v.agencyFeeParty === "third_party" ? v.thirdPartyName : undefined,
      otherCharges: v.otherCharges.filter((c) => c.label || c.kobo).map((c) => ({ label: c.label, amountNaira: naira(c.kobo) })),
    },
    moveOutDate: v.moveOutDate,
    availableFrom: v.availableFrom || undefined,
    room: v.type === "room_replacement" ? { roomType: v.roomType, currentOccupants: Number(v.currentOccupants), maxOccupants: Number(v.maxOccupants), sharedSpaces: v.sharedSpaces, houseRules: lines(v.houseRules), preferences: v.preferences } : undefined,
    reasonForLeaving: v.reasonForLeaving || undefined,
    landlordInformed: v.landlordInformed,
    videoUrls: v.videoUrls.filter(Boolean),
    inspectionWindows: v.windows,
  };
}

/** Four short steps. Each is checked before moving on; the server checks everything again. */
export function ExitWizard({ prefills, neighbourhoods, initial, listingId, termsLocked }: { prefills: Prefill[]; neighbourhoods: string[]; initial?: WizardValues; listingId?: string; termsLocked?: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const form = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [v, setV] = useState<WizardValues>(initial ?? EMPTY);
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const [errs, setErrs] = useState<Record<string, string[]>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof WizardValues>(k: K, val: WizardValues[K]) => setV((s) => ({ ...s, [k]: val }));
  const linked = Boolean(v.tenancyId);

  function go(to: number) {
    setDir(to > step ? 1 : -1);
    setStep(to);
    setError(null);
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      form.current?.scrollIntoView({ block: "start", behavior: "auto" });
    });
  }

  /** Catches what the browser's own checks can't. */
  function stepProblem(): string | null {
    if (step === 1 && v.description.trim().length < 40) return "Describe the home in at least 40 characters.";
    if (step === 1 && v.type === "room_replacement" && Number(v.maxOccupants) < Number(v.currentOccupants)) return "The most people allowed can't be fewer than the number living there now.";
    if (step === 2 && !v.rent) return "Enter the rent.";
    if (step === 2 && v.agencyFeeParty !== "none" && !v.agencyFee) return "Enter the agency fee, or choose “No agency fee”.";
    if (step === 3 && v.windows.some((w) => w.to <= w.from)) return "Each visiting time must end after it starts.";
    return null;
  }

  async function submit() {
    setBusy(true);
    setErrs({});
    try {
      if (listingId) {
        const r = await api<{ approvalReset: boolean }>(`/api/exit-connect/listings/${listingId}`, { method: "PATCH", body: toInput(v) });
        toast.success(r.approvalReset ? "Saved. Ask your landlord to approve the new terms." : "Changes saved");
        router.push(`/tenant/exit-connect/${listingId}`);
      } else {
        const r = await api<{ listingId: string }>("/api/exit-connect/listings", { body: toInput(v) });
        toast.success("Draft saved. Add photos next.");
        router.push(`/tenant/exit-connect/${r.listingId}`);
      }
      router.refresh();
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError("Something went wrong", 0, "ERROR");
      const details = err.details ?? {};
      setErrs(details);
      const first = Object.keys(details)[0]?.split(".")[0];
      const at = STEPS.findIndex((s) => first && (s.fields as readonly string[]).includes(first));
      if (at >= 0 && at !== step) go(at);
      setError(Object.values(details)[0]?.[0] ?? err.message);
      setBusy(false);
    }
  }

  const breakdown = v.rent
    ? exitCostBreakdown({ rentKobo: v.rent, rentPeriod: v.rentPeriod, cautionFeeKobo: v.caution ?? 0, serviceChargeKobo: v.service ?? 0, agreementFeeKobo: v.agreement ?? 0, legalFeeKobo: v.legal ?? 0, agencyFeeKobo: v.agencyFeeParty === "none" ? 0 : (v.agencyFee ?? 0), agencyFeeParty: v.agencyFeeParty, noAgencyFeeConfirmed: v.noAgencyFeeConfirmed, otherCharges: v.otherCharges.filter((c) => c.label && c.kobo).map((c) => ({ label: c.label, amountKobo: c.kobo! })) })
    : null;

  return (
    <div className="grid gap-8 lg:grid-cols-[13rem_1fr] lg:gap-12">
      <nav aria-label="Progress" className="lg:sticky lg:top-8 lg:self-start">
        <p className="mb-2 text-sm font-semibold text-ink-600 lg:hidden">Step {step + 1} of {STEPS.length + LATER.length}: {STEPS[step]!.title}</p>
        <div className="flex gap-1 lg:hidden" aria-hidden>{[...STEPS, ...LATER].map((_, i) => <span key={i} className={cn("h-1.5 flex-1 rounded-full", i <= step ? "bg-emerald-600" : "bg-cream-300")} />)}</div>
        <ol className="hidden space-y-1 lg:block">
          {STEPS.map((s, i) => (
            <li key={s.key}>
              <button type="button" disabled={i > step} onClick={() => go(i)} aria-current={i === step ? "step" : undefined} className={cn("flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left text-sm font-semibold", i === step ? "text-ink-900" : i < step ? "text-ink-700 hover:bg-cream-200" : "text-ink-500")}>
                <span className={cn("grid size-6 shrink-0 place-items-center rounded-full text-xs", i < step ? "bg-emerald-700 text-white" : i === step ? "bg-ink-900 text-white" : "bg-cream-300 text-ink-700")}>{i < step ? <Check className="size-3.5" aria-label="Done" /> : i + 1}</span>
                {s.title}
              </button>
            </li>
          ))}
          {LATER.map((t, i) => <li key={t} className="flex items-center gap-3 px-2 py-2 text-sm font-semibold text-ink-500"><span className="grid size-6 place-items-center rounded-full bg-cream-300 text-xs text-ink-700">{STEPS.length + i + 1}</span>{t}</li>)}
        </ol>
      </nav>

      <form
        ref={form}
        className="min-w-0 max-w-2xl scroll-mt-20"
        onSubmit={(e) => {
          e.preventDefault();
          const problem = stepProblem();
          if (problem) return setError(problem);
          setError(null);
          if (step < STEPS.length - 1) go(step + 1);
          else void submit();
        }}
      >
        <h2 ref={heading} tabIndex={-1} className="mb-5 text-2xl font-bold text-ink-900 focus:outline-none">{STEPS[step]!.title}</h2>
        <AnimatePresence mode="wait" initial={false}>
          <m.div key={step} initial={{ opacity: 0, x: 16 * dir }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 * dir }} transition={{ duration: DURATION.base, ease: EASE_OUT }} className="space-y-6">
            {step === 0 ? (
              <>
                {listingId ? null : (
                  <Choice legend="What are you listing?" name="type" value={v.type} onChange={(x) => set("type", x as ExitListingType)} options={[["upcoming_vacancy", "The whole home", "Everyone is moving out"], ["room_replacement", "My room", "Others are staying"]]} />
                )}
                {!listingId && prefills.length ? (
                  <Field label="Is it one of your Homebase tenancies?" hint="This confirms you rent here, and sends the approval request straight to your landlord's account.">
                    {(f) => (
                      <Select {...f} value={v.tenancyId} onChange={(e) => { const p = prefills.find((x) => x.tenancyId === e.target.value); setV((s) => ({ ...s, tenancyId: e.target.value, ...(p ? { line1: p.line1, lga: p.lga || s.lga, neighbourhood: p.neighbourhood || s.neighbourhood, moveOutDate: s.moveOutDate || p.endDate } : { line1: "" }) })); }}>
                        <option value="">No, I&apos;ll enter the address</option>
                        {prefills.map((p) => <option key={p.tenancyId} value={p.tenancyId}>{p.name}, {p.line1}</option>)}
                      </Select>
                    )}
                  </Field>
                ) : null}
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Local government area" required error={errs["address.lga"]}>{(f) => <Select {...f} value={v.lga} onChange={(e) => set("lga", e.target.value)}><option value="">Choose the LGA</option>{LAGOS_LGAS.map((l) => <option key={l}>{l}</option>)}</Select>}</Field>
                  <Field label="Neighbourhood" required error={errs["address.neighbourhood"]}>{(f) => <><Input {...f} list="wizard-areas" value={v.neighbourhood} maxLength={80} onChange={(e) => set("neighbourhood", e.target.value)} /><datalist id="wizard-areas">{neighbourhoods.map((n) => <option key={n} value={n} />)}</datalist></>}</Field>
                </div>
                <Field label="Street address" required error={errs["address.line1"]} hint={linked ? "Taken from your landlord's record." : "Private. Shown only to your landlord and to people whose visit you confirm."}>{(f) => <Input {...f} value={v.line1} readOnly={linked} maxLength={200} onChange={(e) => set("line1", e.target.value)} className={linked ? "bg-cream-100" : undefined} />}</Field>
                <Field label="Type of home" required error={errs.category}>{(f) => <Select {...f} value={v.category} onChange={(e) => set("category", e.target.value)}><option value="">Choose the type</option>{LISTING_CATEGORIES.filter((c) => c !== "short_let" && c !== "commercial").map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}</Select>}</Field>
                <div className="grid grid-cols-2 gap-4">
                  <Field label="Bedrooms" required error={errs.bedrooms}>{(f) => <Input {...f} type="number" min={0} max={20} value={v.bedrooms} onChange={(e) => set("bedrooms", e.target.value)} />}</Field>
                  <Field label="Bathrooms" required error={errs.bathrooms}>{(f) => <Input {...f} type="number" min={0} max={20} value={v.bathrooms} onChange={(e) => set("bathrooms", e.target.value)} />}</Field>
                </div>
              </>
            ) : null}

            {step === 1 ? (
              <>
                <Field label="Title" required error={errs.title} hint="For example: Bright mini flat near Tejuosho Market">{(f) => <Input {...f} value={v.title} maxLength={120} onChange={(e) => set("title", e.target.value)} />}</Field>
                <Field label="Description" required error={errs.description} hint={`What's good, what isn't, and what works. ${v.description.trim().length < 40 ? `${40 - v.description.trim().length} more characters needed.` : ""}`}>{(f) => <Textarea {...f} rows={6} value={v.description} maxLength={5000} onChange={(e) => set("description", e.target.value)} />}</Field>
                <Field label="Furnishing">{(f) => <Select {...f} value={v.furnishing} onChange={(e) => set("furnishing", e.target.value)}><option value="unfurnished">Unfurnished</option><option value="semi_furnished">Semi-furnished</option><option value="furnished">Furnished</option></Select>}</Field>
                {v.type === "room_replacement" ? (
                  <div className="space-y-5 border-y border-cream-300 py-6">
                    <Field label="Type of room">{(f) => <Select {...f} value={v.roomType} onChange={(e) => set("roomType", e.target.value)}>{EXIT_ROOM_TYPES.map((r) => <option key={r} value={r}>{EXIT_ROOM_LABELS[r]}</option>)}</Select>}</Field>
                    <div className="grid grid-cols-2 gap-4">
                      <Field label="People there now" required error={errs["room.currentOccupants"]}>{(f) => <Input {...f} type="number" min={1} max={20} value={v.currentOccupants} onChange={(e) => set("currentOccupants", e.target.value)} />}</Field>
                      <Field label="Most people allowed" required error={errs["room.maxOccupants"]}>{(f) => <Input {...f} type="number" min={1} max={20} value={v.maxOccupants} onChange={(e) => set("maxOccupants", e.target.value)} />}</Field>
                    </div>
                    <Chips legend="Shared spaces" options={SHARED_SPACES.map((s) => [s, s])} selected={v.sharedSpaces} onToggle={(x) => set("sharedSpaces", toggle(v.sharedSpaces, x))} />
                    <Field label="House rules" hint="One on each line." error={Object.entries(errs).find(([k]) => k.startsWith("room.houseRules"))?.[1]}>{(f) => <Textarea {...f} rows={3} value={v.houseRules} onChange={(e) => set("houseRules", e.target.value)} />}</Field>
                    <Chips legend="Works best for someone who fits" options={ROOMMATE_PREFERENCES.map((s) => [s, s])} selected={v.preferences} onToggle={(x) => set("preferences", toggle(v.preferences, x))} />
                  </div>
                ) : null}
                {FACILITY_GROUPS.map((g) => <Chips key={g.title} legend={g.title} options={g.items.map((i) => [i, FACILITY_LABELS[i as ListingFacility]])} selected={v.amenities} onToggle={(x) => set("amenities", toggle(v.amenities, x))} />)}
                <Field label="What's the neighbourhood like? (optional)" hint="Power, water, noise, flooding, transport, markets." error={errs.neighbourhoodNotes}>{(f) => <Textarea {...f} rows={3} maxLength={1500} value={v.neighbourhoodNotes} onChange={(e) => set("neighbourhoodNotes", e.target.value)} />}</Field>
                <div className="space-y-2">
                  {v.videoUrls.map((u, i) => (
                    <div key={i} className="flex items-end gap-2">
                      <Field label={`Video link ${i + 1}`} className="flex-1" error={errs[`videoUrls.${i}`]} hint="YouTube or Vimeo">{(f) => <Input {...f} type="url" value={u} onChange={(e) => set("videoUrls", v.videoUrls.map((x, n) => (n === i ? e.target.value : x)))} />}</Field>
                      <RemoveButton label={`Remove video ${i + 1}`} onClick={() => set("videoUrls", v.videoUrls.filter((_, n) => n !== i))} />
                    </div>
                  ))}
                  {v.videoUrls.length < EXIT_MAX_VIDEOS ? <AddButton onClick={() => set("videoUrls", [...v.videoUrls, ""])}>Add a video link</AddButton> : null}
                </div>
              </>
            ) : null}

            {step === 2 ? (
              <>
                {termsLocked ? <p className="border-l-2 border-amber-700 pl-3 text-sm text-ink-800">Your landlord approved the current terms. If you change the rent, a charge, the date or the address, the listing is hidden until they approve again.</p> : null}
                <div className="grid gap-4 sm:grid-cols-[1.4fr_1fr]">
                  <Field label="Rent" required error={errs["pricing.rentNaira"]}>{(f) => <MoneyInput {...f} valueKobo={v.rent} onChangeKobo={(k) => set("rent", k)} />}</Field>
                  <Field label="Paid">{(f) => <Select {...f} value={v.rentPeriod} onChange={(e) => set("rentPeriod", e.target.value as "annual")}><option value="annual">Every year</option><option value="monthly">Every month</option></Select>}</Field>
                </div>
                <p className="text-sm text-ink-600">Leave a charge empty if there isn&apos;t one. People can report fees that aren&apos;t listed.</p>
                <div className="grid gap-4 sm:grid-cols-2">
                  {([["caution", "Caution fee"], ["service", "Service charge, per year"], ["agreement", "Agreement fee"], ["legal", "Legal or administrative fee"]] as const).map(([k, l]) => <Field key={k} label={l}>{(f) => <MoneyInput {...f} valueKobo={v[k]} onChangeKobo={(x) => set(k, x)} />}</Field>)}
                </div>
                <div className="space-y-2">
                  {v.otherCharges.map((c, i) => (
                    <div key={i} className="flex items-end gap-2">
                      <Field label="Other charge" className="flex-1" error={errs[`pricing.otherCharges.${i}.label`]}>{(f) => <Input {...f} value={c.label} maxLength={60} placeholder="What it's for" onChange={(e) => set("otherCharges", v.otherCharges.map((x, n) => (n === i ? { ...x, label: e.target.value } : x)))} />}</Field>
                      <Field label="Amount" className="flex-1" error={errs[`pricing.otherCharges.${i}.amountNaira`]}>{(f) => <MoneyInput {...f} valueKobo={c.kobo} onChangeKobo={(k) => set("otherCharges", v.otherCharges.map((x, n) => (n === i ? { ...x, kobo: k } : x)))} />}</Field>
                      <RemoveButton label={`Remove charge ${i + 1}`} onClick={() => set("otherCharges", v.otherCharges.filter((_, n) => n !== i))} />
                    </div>
                  ))}
                  {v.otherCharges.length < 10 ? <AddButton onClick={() => set("otherCharges", [...v.otherCharges, { label: "", kobo: null }])}>Add another charge</AddButton> : null}
                </div>
                <Choice legend="Is there an agency fee?" name="agency" value={v.agencyFeeParty} onChange={(x) => set("agencyFeeParty", x as AgencyFeeParty)} options={[["none", "No agency fee", ""], ["owner", "Yes, to me", ""], ["third_party", "Yes, to someone else", ""]]} />
                {v.agencyFeeParty === "none" ? (
                  <Checkbox checked={v.noAgencyFeeConfirmed} onChange={(e) => set("noAgencyFeeConfirmed", e.target.checked)} label="I confirm nobody will charge the next tenant an agency or finder's fee" description="Needed before the listing can say “No agency fee”. False claims lead to removal." />
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Agency fee" required error={errs["pricing.agencyFeeNaira"]}>{(f) => <MoneyInput {...f} valueKobo={v.agencyFee} onChangeKobo={(k) => set("agencyFee", k)} />}</Field>
                    {v.agencyFeeParty === "third_party" ? <Field label="Who charges it" required error={errs["pricing.thirdPartyName"]}>{(f) => <Input {...f} value={v.thirdPartyName} maxLength={120} onChange={(e) => set("thirdPartyName", e.target.value)} />}</Field> : null}
                  </div>
                )}
                {breakdown ? <p className="flex items-baseline justify-between gap-4 border-t-2 border-ink-900 pt-3 font-bold text-ink-900" aria-live="polite">The next tenant pays to move in <span className="tabular display text-2xl">{formatKobo(breakdown.totalKobo).replace(/\.00$/, "")}</span></p> : null}
              </>
            ) : null}

            {step === 3 ? (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="When do you move out?" required error={errs.moveOutDate}>{(f) => <Input {...f} type="date" value={v.moveOutDate} onChange={(e) => set("moveOutDate", e.target.value)} />}</Field>
                  <Field label="Free from (optional)" error={errs.availableFrom} hint="If the landlord needs time for repairs.">{(f) => <Input {...f} type="date" min={v.moveOutDate} value={v.availableFrom} onChange={(e) => set("availableFrom", e.target.value)} />}</Field>
                </div>
                <fieldset>
                  <legend className="text-sm font-medium text-ink-800">When can people visit?</legend>
                  <p className="text-sm text-ink-600">Leave this empty to agree a time with each person.</p>
                  <div className="mt-3 space-y-2">
                    {v.windows.map((w, i) => {
                      const change = (o: Partial<AvailabilityWindow>) => set("windows", v.windows.map((x, n) => (n === i ? { ...x, ...o } : x)));
                      return (
                        <div key={i} className="grid grid-cols-[1.3fr_1fr_1fr_auto] items-center gap-2">
                          <Select aria-label="Day" value={w.day} onChange={(e) => change({ day: Number(e.target.value) })}>{WEEKDAYS.map((d, n) => <option key={d} value={n}>{d}</option>)}</Select>
                          <Input aria-label="From" type="time" required value={w.from} onChange={(e) => change({ from: e.target.value })} className="px-2" />
                          <Input aria-label="To" type="time" required value={w.to} onChange={(e) => change({ to: e.target.value })} className="px-2" />
                          <RemoveButton label={`Remove ${WEEKDAYS[w.day]}`} onClick={() => set("windows", v.windows.filter((_, n) => n !== i))} />
                        </div>
                      );
                    })}
                    {v.windows.length < 14 ? <AddButton onClick={() => set("windows", [...v.windows, { day: 6, from: "10:00", to: "14:00" }])}>Add a visiting time</AddButton> : null}
                  </div>
                </fieldset>
                <Field label="Why are you leaving? (optional)" hint="Only your landlord and Homebase see this." error={errs.reasonForLeaving}>{(f) => <Textarea {...f} rows={2} maxLength={500} value={v.reasonForLeaving} onChange={(e) => set("reasonForLeaving", e.target.value)} />}</Field>
                <Checkbox checked={v.landlordInformed} onChange={(e) => set("landlordInformed", e.target.checked)} label="I've told my landlord I'm leaving" description="You don't have to have done this yet, but they'll need to approve the listing." />
              </>
            ) : null}
          </m.div>
        </AnimatePresence>
        <div className="mt-8 space-y-4">
          <FormError message={error} />
          <div className="flex items-center justify-between gap-3 border-t border-cream-300 pt-5">
            {step > 0 ? <Button type="button" variant="ghost" size="lg" onClick={() => go(step - 1)}>Back</Button> : <span />}
            <Button type="submit" size="lg" loading={busy}>{step < STEPS.length - 1 ? "Continue" : listingId ? "Save changes" : "Save draft and add photos"}</Button>
          </div>
        </div>
      </form>
    </div>
  );
}

function Choice({ legend, name, value, onChange, options }: { legend: string; name: string; value: string; onChange: (v: string) => void; options: [string, string, string][] }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium text-ink-800">{legend}</legend>
      <div className={cn("grid gap-2", options.length === 3 ? "sm:grid-cols-3" : "grid-cols-2")}>
        {options.map(([k, l, d]) => (
          <label key={k} className="cursor-pointer rounded-xl border border-cream-300 bg-white px-4 py-3 has-[:checked]:border-ink-900 has-[:checked]:ring-1 has-[:checked]:ring-ink-900 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-emerald-600">
            <input type="radio" name={name} value={k} checked={value === k} onChange={() => onChange(k)} className="sr-only" />
            <span className="block text-sm font-bold text-ink-900">{l}</span>
            {d ? <span className="text-sm text-ink-600">{d}</span> : null}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Chips({ legend, options, selected, onToggle }: { legend: string; options: [string, string][]; selected: string[]; onToggle: (v: string) => void }): ReactNode {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium text-ink-800">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(([k, l]) => (
          <label key={k} className="cursor-pointer rounded-xl border border-cream-300 bg-white px-3 py-2 text-sm font-semibold text-ink-700 has-[:checked]:border-emerald-600 has-[:checked]:bg-emerald-50 has-[:checked]:text-emerald-800 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-emerald-600">
            <input type="checkbox" checked={selected.includes(k)} onChange={() => onToggle(k)} className="sr-only" />{l}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function AddButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return <Button type="button" variant="outline" onClick={onClick}><Plus className="size-4" aria-hidden /> {children}</Button>;
}
function RemoveButton({ onClick, label }: { onClick: () => void; label: string }) {
  return <button type="button" onClick={onClick} aria-label={label} className="grid size-11 shrink-0 place-items-center rounded-xl text-ink-600 hover:bg-rose-50 hover:text-rose-700"><X className="size-4" /></button>;
}
