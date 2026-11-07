"use client";

import { Lock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api-client";
import { useToast } from "@/components/ui/toast";

interface Profile {
  monthlyIncomeNaira: number | null;
  primaryMode: string;
  maxCommuteBudgetPct: number;
  workplaceZoneId: string | null;
  workplaceId: string | null;
  workplaceLabel: string | null;
  maxCommuteMinutes: number | null;
}

/**
 * Edits the signed-in user's private monthly income. The input has no `name`, so it can sit inside the
 * search form without ever being submitted in the URL. Saved through PUT /api/user/commute-profile only.
 */
export function IncomeControl({ hasIncome }: { hasIncome: boolean }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const router = useRouter();

  async function load() {
    setOpen(true);
    try {
      const { profile } = await api<{ profile: Profile | null }>("/api/user/commute-profile");
      setValue(profile?.monthlyIncomeNaira ? String(profile.monthlyIncomeNaira) : "");
    } catch {
      /* keep empty */
    }
  }

  async function save(clear = false) {
    setBusy(true);
    try {
      const { profile } = await api<{ profile: Profile | null }>("/api/user/commute-profile");
      const n = clear ? null : Number(value.replace(/[^0-9]/g, "")) || null;
      await api("/api/user/commute-profile", {
        method: "PUT",
        body: {
          workplaceZoneId: profile?.workplaceZoneId ?? null,
          workplaceId: profile?.workplaceId ?? null,
          workplaceLabel: profile?.workplaceLabel ?? null,
          primaryMode: profile?.primaryMode ?? "mixed",
          maxCommuteBudgetPct: profile?.maxCommuteBudgetPct ?? 40,
          maxCommuteMinutes: profile?.maxCommuteMinutes ?? null,
          monthlyIncomeNaira: n,
        },
      });
      toast.success(n ? "Income saved privately" : "Income removed");
      setOpen(false);
      setValue("");
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-ink-600">
      <Lock className="size-3.5 text-emerald-700" aria-hidden />
      {open ? (
        <>
          <label className="sr-only" htmlFor="private-income">Monthly take-home income (₦)</label>
          <input
            id="private-income"
            inputMode="numeric"
            autoComplete="off"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void save();
              }
            }}
            placeholder="Monthly take-home (₦)"
            className="h-9 w-48 rounded-lg border border-cream-300 bg-white px-2 text-sm"
          />
          <button type="button" disabled={busy} onClick={() => void save()} className="rounded-lg bg-ink-900 px-3 py-2 font-semibold text-white disabled:opacity-50">Save privately</button>
          {hasIncome ? <button type="button" disabled={busy} onClick={() => void save(true)} className="font-semibold text-rose-700 hover:underline">Remove</button> : null}
          <button type="button" onClick={() => setOpen(false)} className="font-semibold text-ink-500 hover:underline">Cancel</button>
        </>
      ) : (
        <>
          <span>{hasIncome ? "Your income is saved privately. Only you can see it." : "Add your monthly income to see affordability. Only you can see it."}</span>
          <button type="button" onClick={() => void load()} className="font-semibold text-emerald-700 hover:underline">{hasIncome ? "Change" : "Add income"}</button>
        </>
      )}
    </div>
  );
}
