"use client";

import { Lock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { MODE_LABELS, type Place } from "./true-cost-card";

interface Profile {
  workplaceZoneId: string | null;
  workplaceId: string | null;
  workplaceLabel: string | null;
  primaryMode: string;
  monthlyIncomeNaira: number | null;
  maxCommuteBudgetPct: number;
  maxCommuteMinutes: number | null;
}

const ctl = "mt-1 h-11 w-full rounded-xl border border-cream-300 bg-white px-3 text-sm font-normal text-ink-900";

/**
 * Workplace + private income. Income is loaded from the owner-only endpoint on mount (never rendered
 * into server HTML) and is never shown to landlords, roommates or anyone else.
 */
export function CommuteProfileForm({ places }: { places: Place }) {
  const [loaded, setLoaded] = useState(false);
  const [place, setPlace] = useState(""); // "w:<id>" workplace or "z:<id>" zone
  const [mode, setMode] = useState("mixed");
  const [income, setIncome] = useState("");
  const [pct, setPct] = useState("40");
  const [minutes, setMinutes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const toast = useToast();

  useEffect(() => {
    api<{ profile: Profile | null }>("/api/user/commute-profile")
      .then(({ profile: p }) => {
        if (p) {
          setPlace(p.workplaceId ? `w:${p.workplaceId}` : p.workplaceZoneId ? `z:${p.workplaceZoneId}` : "");
          setMode(p.primaryMode);
          setIncome(p.monthlyIncomeNaira ? String(p.monthlyIncomeNaira) : "");
          setPct(String(p.maxCommuteBudgetPct));
          setMinutes(p.maxCommuteMinutes ? String(p.maxCommuteMinutes) : "");
        }
      })
      .catch(() => undefined)
      .finally(() => setLoaded(true));
  }, []);

  if (!loaded) return <p className="text-sm text-ink-500">Loading…</p>;
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const [kind, id] = place.split(":");
        try {
          await api("/api/user/commute-profile", {
            method: "PUT",
            body: {
              workplaceId: kind === "w" ? id : null,
              workplaceZoneId: kind === "z" ? id : null,
              primaryMode: mode,
              monthlyIncomeNaira: Number(income.replace(/[^0-9]/g, "")) || null,
              maxCommuteBudgetPct: Number(pct) || 40,
              maxCommuteMinutes: Number(minutes) || null,
            },
          });
          toast.success("Saved. True cost now shows on every home.");
          router.refresh();
        } catch (err) {
          setError(err instanceof Error ? err.message : "Couldn't save");
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="block text-sm font-medium text-ink-800">Where you work or study
        <select value={place} onChange={(e) => setPlace(e.target.value)} className={ctl}>
          <option value="">Not set</option>
          {places.workplaces.length ? <optgroup label="Workplaces">{places.workplaces.map((w) => <option key={w.id} value={`w:${w.id}`}>{w.name}</option>)}</optgroup> : null}
          <optgroup label="Areas">{places.zones.map((z) => <option key={z.id} value={`z:${z.id}`}>{z.name}</option>)}</optgroup>
        </select>
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium text-ink-800">Usual way to travel
          <select value={mode} onChange={(e) => setMode(e.target.value)} className={ctl}>{["mixed", "danfo", "brt", "keke", "ride_hailing"].map((m) => <option key={m} value={m}>{MODE_LABELS[m]}</option>)}</select>
        </label>
        <label className="block text-sm font-medium text-ink-800">Longest commute you&apos;d accept
          <select value={minutes} onChange={(e) => setMinutes(e.target.value)} className={ctl}><option value="">No limit</option>{[30, 45, 60, 75, 90, 120].map((m) => <option key={m} value={m}>{m} min one way</option>)}</select>
        </label>
      </div>
      <div className="rounded-xl bg-cream-50 p-4">
        <p className="flex items-center gap-2 text-sm font-semibold text-ink-900"><Lock className="size-4 text-emerald-700" aria-hidden /> Private: only you can see this</p>
        <div className="mt-2 grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium text-ink-800">Monthly take-home income (₦)
            <input inputMode="numeric" autoComplete="off" value={income} onChange={(e) => setIncome(e.target.value)} placeholder="Optional" className={ctl} />
          </label>
          <label className="block text-sm font-medium text-ink-800">Max share for rent + commute
            <select value={pct} onChange={(e) => setPct(e.target.value)} className={ctl}>{[25, 30, 35, 40, 45, 50].map((p) => <option key={p} value={p}>{p}%</option>)}</select>
          </label>
        </div>
        <p className="mt-2 text-xs text-ink-500">Used only to label homes as Comfortable, Manageable, Stretched or High risk for you. Never shown to landlords, roommates or in any search link, and never written to our logs.</p>
      </div>
      <FormError message={error} />
      <Button type="submit" loading={busy}>Save</Button>
    </form>
  );
}
