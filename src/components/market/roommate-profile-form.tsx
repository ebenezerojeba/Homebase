"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiError, api } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { LIFESTYLE_LABELS } from "./roommate-ui";

type Lifestyle = { cleanliness: number; smoking: string; pets: string; sleep: string; guests: string; noise: string; cooking: string };
export interface RoommateFormValues {
  displayName: string;
  discoverable: boolean;
  visibleFields: { institution: boolean; occupation: boolean; budget: boolean; bio: boolean };
  occupation: string;
  institutionId: string;
  campus: string;
  preferredAreas: string;
  budgetMinMonthlyNaira: string;
  budgetMaxMonthlyNaira: string;
  arrangement: string;
  moveInDate: string;
  lookingForRoommate: boolean;
  lifestyle: Lifestyle;
  bio: string;
}

const ctl = "mt-1 h-11 w-full rounded-xl border border-cream-300 bg-white px-3 text-sm font-normal text-ink-900";
const lbl = "block text-sm font-medium text-ink-800";

export function RoommateProfileForm({ initial, defaultName, institutions }: { initial: RoommateFormValues | null; defaultName: string; institutions: { id: string; name: string }[]; hasZones: boolean }) {
  const [v, setV] = useState<RoommateFormValues>(
    initial ?? {
      displayName: defaultName,
      discoverable: true,
      visibleFields: { institution: true, occupation: true, budget: true, bio: true },
      occupation: "professional",
      institutionId: "",
      campus: "",
      preferredAreas: "",
      budgetMinMonthlyNaira: "",
      budgetMaxMonthlyNaira: "",
      arrangement: "own_room",
      moveInDate: "",
      lookingForRoommate: true,
      lifestyle: { cleanliness: 3, smoking: "never", pets: "no_pets", sleep: "flexible", guests: "sometimes", noise: "moderate", cooking: "sometimes" },
      bio: "",
    },
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string[]>>({});
  const toast = useToast();
  const router = useRouter();
  const set = <K extends keyof RoommateFormValues>(k: K, val: RoommateFormValues[K]) => setV({ ...v, [k]: val });
  const setLife = (k: keyof Lifestyle, val: string | number) => setV({ ...v, lifestyle: { ...v.lifestyle, [k]: val } });
  const err = (k: string) => (fields[k]?.[0] ? <span className="mt-1 block text-xs font-medium text-rose-700">{fields[k]![0]}</span> : null);

  return (
    <form
      className="space-y-6"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        setFields({});
        try {
          await api("/api/roommates/profile", {
            method: "PUT",
            body: {
              displayName: v.displayName,
              discoverable: v.discoverable,
              visibleFields: v.visibleFields,
              occupation: v.occupation,
              institutionId: v.institutionId || null,
              campus: v.campus.trim() || undefined,
              preferredAreas: v.preferredAreas.split(",").map((s) => s.trim()).filter((s) => s.length >= 2).slice(0, 10),
              budgetMinMonthlyNaira: Number(v.budgetMinMonthlyNaira.replace(/[^0-9]/g, "")) || 0,
              budgetMaxMonthlyNaira: Number(v.budgetMaxMonthlyNaira.replace(/[^0-9]/g, "")) || 0,
              arrangement: v.arrangement,
              moveInDate: v.moveInDate,
              lookingForRoommate: v.lookingForRoommate,
              lifestyle: { ...v.lifestyle, cleanliness: Number(v.lifestyle.cleanliness) },
              bio: v.bio.trim() || undefined,
            },
          });
          toast.success("Profile saved");
          router.push("/roommates");
          router.refresh();
        } catch (e2) {
          if (e2 instanceof ApiError && e2.details) setFields(e2.details);
          setError(e2 instanceof Error ? e2.message : "Couldn't save");
        } finally {
          setBusy(false);
        }
      }}
    >
      <section className="space-y-4 rounded-2xl border border-cream-300 bg-white p-5">
        <h2 className="font-bold text-ink-900">About you</h2>
        <label className={lbl}>Display name<input value={v.displayName} onChange={(e) => set("displayName", e.target.value)} maxLength={40} required className={ctl} />{err("displayName")}</label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={lbl}>I am a
            <select value={v.occupation} onChange={(e) => set("occupation", e.target.value)} className={ctl}>
              <option value="student">Student</option>
              <option value="professional">Working professional</option>
              <option value="other">Other</option>
            </select>
          </label>
          <label className={lbl}>Institution (optional)
            <select value={v.institutionId} onChange={(e) => set("institutionId", e.target.value)} className={ctl}>
              <option value="">None</option>
              {institutions.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </select>
          </label>
        </div>
        <label className={lbl}>Short bio (optional)<textarea value={v.bio} onChange={(e) => set("bio", e.target.value)} rows={3} maxLength={600} className="mt-1 block w-full rounded-xl border border-cream-300 p-3 text-sm font-normal" placeholder="What you do, what you're like to live with. Please don't include phone numbers." /></label>
      </section>

      <section className="space-y-4 rounded-2xl border border-cream-300 bg-white p-5">
        <h2 className="font-bold text-ink-900">What you&apos;re looking for</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={lbl}>Budget per month — from (₦)<input inputMode="numeric" value={v.budgetMinMonthlyNaira} onChange={(e) => set("budgetMinMonthlyNaira", e.target.value)} required className={ctl} /></label>
          <label className={lbl}>to (₦)<input inputMode="numeric" value={v.budgetMaxMonthlyNaira} onChange={(e) => set("budgetMaxMonthlyNaira", e.target.value)} required className={ctl} />{err("budgetMaxMonthlyNaira")}</label>
          <label className={lbl}>Preferred areas<input value={v.preferredAreas} onChange={(e) => set("preferredAreas", e.target.value)} placeholder="Yaba, Surulere, Gbagada" className={ctl} /><span className="mt-1 block text-xs font-normal text-ink-500">Separate with commas</span></label>
          <label className={lbl}>Move-in date<input type="date" value={v.moveInDate} onChange={(e) => set("moveInDate", e.target.value)} required className={ctl} />{err("moveInDate")}</label>
          <label className={lbl}>Room arrangement
            <select value={v.arrangement} onChange={(e) => set("arrangement", e.target.value)} className={ctl}>
              <option value="own_room">My own room</option>
              <option value="shared_room">Happy to share a room</option>
              <option value="any">Either</option>
            </select>
          </label>
        </div>
      </section>

      <section className="space-y-4 rounded-2xl border border-cream-300 bg-white p-5">
        <h2 className="font-bold text-ink-900">Lifestyle</h2>
        <label className={lbl}>How tidy are you? <span className="tabular font-bold">{v.lifestyle.cleanliness}/5</span>
          <input type="range" min={1} max={5} value={v.lifestyle.cleanliness} onChange={(e) => setLife("cleanliness", Number(e.target.value))} className="mt-2 w-full accent-emerald-700" />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          {(["smoking", "pets", "sleep", "guests", "noise", "cooking"] as const).map((key) => (
            <label key={key} className={lbl}>{key[0]!.toUpperCase() + key.slice(1)}
              <select value={v.lifestyle[key]} onChange={(e) => setLife(key, e.target.value)} className={ctl}>
                {Object.entries(LIFESTYLE_LABELS[key]!).map(([val, l]) => <option key={val} value={val}>{l}</option>)}
              </select>
            </label>
          ))}
        </div>
      </section>

      <section className="space-y-3 rounded-2xl border border-cream-300 bg-white p-5">
        <h2 className="font-bold text-ink-900">Privacy</h2>
        <label className="flex items-start gap-3 text-sm text-ink-800"><input type="checkbox" checked={v.discoverable} onChange={(e) => set("discoverable", e.target.checked)} className="mt-0.5 size-4 accent-emerald-700" /> <span><strong>Show my profile</strong> to other members looking for roommates. Turn off to hide it at any time.</span></label>
        <label className="flex items-start gap-3 text-sm text-ink-800"><input type="checkbox" checked={v.lookingForRoommate} onChange={(e) => set("lookingForRoommate", e.target.checked)} className="mt-0.5 size-4 accent-emerald-700" /> <span>I&apos;m currently looking for a roommate</span></label>
        <fieldset className="text-sm text-ink-800">
          <legend className="mb-1 font-medium">Others can see my…</legend>
          <div className="flex flex-wrap gap-4">
            {(["occupation", "institution", "budget", "bio"] as const).map((f) => (
              <label key={f} className="inline-flex items-center gap-2"><input type="checkbox" checked={v.visibleFields[f]} onChange={(e) => set("visibleFields", { ...v.visibleFields, [f]: e.target.checked })} className="size-4 accent-emerald-700" /> {f[0]!.toUpperCase() + f.slice(1)}</label>
            ))}
          </div>
        </fieldset>
        <p className="text-xs text-ink-500">Your email, phone number and surname are never shown. Chat opens only after you both accept.</p>
      </section>
      <FormError message={error} />
      <Button type="submit" size="lg" loading={busy} className="w-full sm:w-auto">Save profile</Button>
    </form>
  );
}
