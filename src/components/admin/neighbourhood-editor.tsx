"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api-client";
import { LAGOS_LGAS } from "@/lib/lagos";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

const ctl = "h-9 rounded-lg border border-cream-300 bg-white px-2 text-sm";

export interface NeighbourhoodRow {
  id: string;
  lga: string;
  name: string;
  sortOrder: number;
  active: boolean;
}

/** Inline add / rename / move / reorder / hide for one LGA's neighbourhoods. */
export function NeighbourhoodEditor({ lga, rows }: { lga: string; rows: NeighbourhoodRow[] }) {
  const router = useRouter();
  const toast = useToast();
  const [adding, setAdding] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  async function save(r: NeighbourhoodRow, patch: Partial<NeighbourhoodRow>) {
    setBusy(r.id);
    try {
      await api(`/api/admin/locations/${r.id}`, { method: "PUT", body: { lga: patch.lga ?? r.lga, name: patch.name ?? r.name, sortOrder: patch.sortOrder ?? r.sortOrder, active: patch.active ?? r.active } });
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-2">
      <ul className="space-y-1.5">
        {rows.map((r) => (
          <li key={r.id} className={`flex flex-wrap items-center gap-2 ${r.active ? "" : "opacity-60"}`}>
            <input defaultValue={r.name} aria-label="Name" className={`${ctl} w-44`} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== r.name && void save(r, { name: e.target.value.trim() })} />
            <input type="number" defaultValue={r.sortOrder} aria-label="Order" className={`${ctl} w-20`} onBlur={(e) => Number(e.target.value) !== r.sortOrder && void save(r, { sortOrder: Number(e.target.value) || 0 })} />
            <select defaultValue={r.lga} aria-label="LGA" className={`${ctl} w-40`} onChange={(e) => void save(r, { lga: e.target.value })}>
              {LAGOS_LGAS.map((l) => <option key={l}>{l}</option>)}
            </select>
            <button type="button" disabled={busy === r.id} onClick={() => void save(r, { active: !r.active })} className="text-xs font-semibold text-emerald-700 hover:underline disabled:opacity-50">
              {r.active ? "Hide" : "Show"}
            </button>
          </li>
        ))}
      </ul>
      <form
        className="flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!adding.trim()) return;
          setBusy("new");
          try {
            await api("/api/admin/locations", { body: { lga, name: adding.trim(), sortOrder: (rows.at(-1)?.sortOrder ?? 0) + 10, active: true } });
            setAdding("");
            router.refresh();
          } catch (e2) {
            toast.error(e2 instanceof Error ? e2.message : "Couldn't add");
          } finally {
            setBusy(null);
          }
        }}
      >
        <input value={adding} onChange={(e) => setAdding(e.target.value)} placeholder={`Add a neighbourhood in ${lga}`} className={`${ctl} w-64`} />
        <Button type="submit" size="sm" variant="outline" loading={busy === "new"}>Add</Button>
      </form>
    </div>
  );
}
