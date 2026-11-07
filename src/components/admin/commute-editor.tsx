"use client";

import { Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiError, api } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormError } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";

const MODES = ["mixed", "danfo", "brt", "keke", "ride_hailing"] as const;
const SOURCES = [["field_survey", "Field survey"], ["partner", "Partner data"], ["crowdsource", "Commuter reports"], ["manual_estimate", "Manual estimate"]] as const;
const ctl = "mt-1 h-10 w-full rounded-xl border border-cream-300 bg-white px-3 text-sm font-normal";
const lbl = "block text-xs font-semibold text-ink-600";

export interface FareRowData {
  id?: string;
  originZoneId: string;
  destinationZoneId: string;
  mode: string;
  fareMinNaira: number;
  fareTypicalNaira: number;
  fareMaxNaira: number;
  durationMinMinutes: number;
  durationTypicalMinutes: number;
  durationMaxMinutes: number;
  peakMultiplier: number;
  dataSource: string;
  lastVerifiedAt: string;
}

/** Create or edit one fare row. Every save is audit-logged server-side with before/after values. */
export function FareDialog({ zones, initial }: { zones: { id: string; name: string }[]; initial?: FareRowData }) {
  const today = new Date().toISOString().slice(0, 10);
  const [v, setV] = useState<FareRowData>(
    initial ?? { originZoneId: "", destinationZoneId: "", mode: "mixed", fareMinNaira: 0, fareTypicalNaira: 0, fareMaxNaira: 0, durationMinMinutes: 0, durationTypicalMinutes: 0, durationMaxMinutes: 0, peakMultiplier: 1.2, dataSource: "field_survey", lastVerifiedAt: today },
  );
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const toast = useToast();
  const num = (k: keyof FareRowData) => (
    <input type="number" min={0} step={k === "peakMultiplier" ? 0.05 : 1} value={v[k] as number} onChange={(e) => setV({ ...v, [k]: Number(e.target.value) })} className={ctl} />
  );
  return (
    <Dialog open={open} onOpenChange={setOpen} size="lg" title={initial ? "Edit fare" : "Add a fare"} description="One-way fares in naira. Typical must sit between min and max." trigger={initial ? <button type="button" aria-label="Edit fare" className="grid size-8 place-items-center rounded-lg text-ink-500 hover:bg-cream-100"><Pencil className="size-4" /></button> : <Button>Add fare</Button>}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          const { id, ...body } = v;
          try {
            await api(id ? `/api/admin/commute/fare-matrix/${id}` : "/api/admin/commute/fare-matrix", { method: id ? "PUT" : "POST", body: { ...body, lastVerifiedAt: new Date(`${body.lastVerifiedAt.slice(0, 10)}T12:00:00Z`).toISOString() } });
            toast.success("Fare saved and search cache updated");
            setOpen(false);
            router.refresh();
          } catch (err) {
            const d = err instanceof ApiError && err.details ? Object.values(err.details)[0]?.[0] : null;
            setError(d ?? (err instanceof Error ? err.message : "Couldn't save"));
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <label className={lbl}>From (home area)<select value={v.originZoneId} onChange={(e) => setV({ ...v, originZoneId: e.target.value })} required className={ctl}><option value="">Choose</option>{zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</select></label>
          <label className={lbl}>To (work area)<select value={v.destinationZoneId} onChange={(e) => setV({ ...v, destinationZoneId: e.target.value })} required className={ctl}><option value="">Choose</option>{zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</select></label>
          <label className={lbl}>Mode<select value={v.mode} onChange={(e) => setV({ ...v, mode: e.target.value })} className={ctl}>{MODES.map((m) => <option key={m} value={m}>{m.replace("_", " ")}</option>)}</select></label>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className={lbl}>Fare min (₦){num("fareMinNaira")}</label>
          <label className={lbl}>Fare typical (₦){num("fareTypicalNaira")}</label>
          <label className={lbl}>Fare max (₦){num("fareMaxNaira")}</label>
          <label className={lbl}>Minutes min{num("durationMinMinutes")}</label>
          <label className={lbl}>Minutes typical{num("durationTypicalMinutes")}</label>
          <label className={lbl}>Minutes max{num("durationMaxMinutes")}</label>
          <label className={lbl}>Peak multiplier{num("peakMultiplier")}</label>
          <label className={lbl}>Source<select value={v.dataSource} onChange={(e) => setV({ ...v, dataSource: e.target.value })} className={ctl}>{SOURCES.map(([s, l]) => <option key={s} value={s}>{l}</option>)}</select></label>
          <label className={lbl}>Last verified<input type="date" value={v.lastVerifiedAt.slice(0, 10)} max={today} onChange={(e) => setV({ ...v, lastVerifiedAt: e.target.value })} className={ctl} /></label>
        </div>
        <FormError message={error} />
        <Button type="submit" loading={busy}>Save fare</Button>
      </form>
    </Dialog>
  );
}

export function ZoneForm() {
  const [v, setV] = useState({ name: "", city: "Lagos", state: "Lagos", centroidLat: "", centroidLng: "", zoneType: "residential", electricity: "", water: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const toast = useToast();
  return (
    <form
      className="grid gap-3 sm:grid-cols-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await api("/api/admin/commute/zones", { body: { name: v.name, city: v.city, state: v.state, centroidLat: Number(v.centroidLat), centroidLng: Number(v.centroidLng), zoneType: v.zoneType, electricityDefaultMonthlyNaira: v.electricity ? Number(v.electricity) : null, waterDefaultMonthlyNaira: v.water ? Number(v.water) : null } });
          toast.success("Zone added");
          setV({ ...v, name: "", centroidLat: "", centroidLng: "" });
          router.refresh();
        } catch (err) {
          setError(err instanceof Error ? err.message : "Couldn't add");
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className={lbl}>Name<input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} required className={ctl} /></label>
      <label className={lbl}>City<input value={v.city} onChange={(e) => setV({ ...v, city: e.target.value })} required className={ctl} /></label>
      <label className={lbl}>State<input value={v.state} onChange={(e) => setV({ ...v, state: e.target.value })} required className={ctl} /></label>
      <label className={lbl}>Type<select value={v.zoneType} onChange={(e) => setV({ ...v, zoneType: e.target.value })} className={ctl}><option value="residential">Residential</option><option value="commercial">Commercial</option><option value="mixed">Mixed</option></select></label>
      <label className={lbl}>Centre latitude<input inputMode="decimal" value={v.centroidLat} onChange={(e) => setV({ ...v, centroidLat: e.target.value })} required className={ctl} /></label>
      <label className={lbl}>Centre longitude<input inputMode="decimal" value={v.centroidLng} onChange={(e) => setV({ ...v, centroidLng: e.target.value })} required className={ctl} /></label>
      <label className={lbl}>Default electricity/mo (₦, optional)<input inputMode="numeric" value={v.electricity} onChange={(e) => setV({ ...v, electricity: e.target.value })} className={ctl} /></label>
      <label className={lbl}>Default water/mo (₦, optional)<input inputMode="numeric" value={v.water} onChange={(e) => setV({ ...v, water: e.target.value })} className={ctl} /></label>
      <div className="sm:col-span-4"><FormError message={error} /><Button type="submit" size="sm" loading={busy}>Add zone</Button></div>
    </form>
  );
}

export function WorkplaceForm({ zones }: { zones: { id: string; name: string }[] }) {
  const [v, setV] = useState({ name: "", zoneId: "", lat: "", lng: "", promoted: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const toast = useToast();
  return (
    <form
      className="grid gap-3 sm:grid-cols-5"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await api("/api/admin/commute/workplaces", { body: { name: v.name, zoneId: v.zoneId, lat: Number(v.lat), lng: Number(v.lng), promoted: v.promoted } });
          toast.success("Workplace added");
          setV({ name: "", zoneId: "", lat: "", lng: "", promoted: false });
          router.refresh();
        } catch (err) {
          setError(err instanceof Error ? err.message : "Couldn't add");
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className={lbl}>Name<input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} required className={ctl} /></label>
      <label className={lbl}>Zone<select value={v.zoneId} onChange={(e) => setV({ ...v, zoneId: e.target.value })} required className={ctl}><option value="">Choose</option>{zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</select></label>
      <label className={lbl}>Latitude<input inputMode="decimal" value={v.lat} onChange={(e) => setV({ ...v, lat: e.target.value })} required className={ctl} /></label>
      <label className={lbl}>Longitude<input inputMode="decimal" value={v.lng} onChange={(e) => setV({ ...v, lng: e.target.value })} required className={ctl} /></label>
      <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={v.promoted} onChange={(e) => setV({ ...v, promoted: e.target.checked })} className="size-4 accent-emerald-700" /> Show first</label>
      <div className="sm:col-span-5"><FormError message={error} /><Button type="submit" size="sm" loading={busy}>Add workplace</Button></div>
    </form>
  );
}
