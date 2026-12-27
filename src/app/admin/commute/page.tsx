import { FareDialog, WorkplaceForm, ZoneForm } from "@/components/admin/commute-editor";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, PageHeader, Stat } from "@/components/ui/card";
import { Pagination } from "@/components/ui/misc";
import { requirePageActor } from "@/server/auth/current";
import { adminCommuteOverview, adminListFares, fareFilter, listZones } from "@/server/services/commute";
import { forbiddenUnless } from "../permission";
import { STALE_AFTER_DAYS } from "@/lib/true-cost";

export const metadata = { title: "Commute data" };

const SOURCE_LABELS: Record<string, string> = { field_survey: "Field survey", partner: "Partner", crowdsource: "Commuter reports", manual_estimate: "Manual estimate" };

const isStale = (d: Date) => new Date(d).getTime() < Date.now() - STALE_AFTER_DAYS * 86400_000;

export default async function CommuteAdminPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requirePageActor("admin");
  forbiddenUnless(actor, "commute_data");
  const sp = await searchParams;
  const parsed = fareFilter.safeParse(Object.fromEntries(Object.entries(sp).filter(([, v]) => v)));
  const f = parsed.success ? parsed.data : fareFilter.parse({});
  const [overview, fares, zones] = await Promise.all([adminCommuteOverview(actor), adminListFares(actor, f), listZones()]);
  const zoneOpts = zones.map((z) => ({ id: z._id.toString(), name: z.name }));
  const qs = (page: number) => {
    const p = new URLSearchParams(Object.entries({ ...sp, page: String(page) }).filter(([, v]) => v) as [string, string][]);
    return `/admin/commute?${p.toString()}`;
  };

  return (
    <>
      <PageHeader title="Commute data" description="Fare matrix behind the true-cost calculator. Every change is audit-logged with before/after values and updates search results straight away." actions={<FareDialog zones={zoneOpts} />} />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Zones" value={overview.zones} />
        <Stat label="Workplaces" value={overview.workplaces} />
        <Stat label="Fare rows" value={overview.pairs} />
        <Stat label="Stale (over 90 days)" value={overview.stale} tone={overview.stale ? "warning" : "default"} />
      </div>
      <p className="mb-6 text-sm text-ink-600">By source: {Object.entries(overview.bySource).map(([k, n]) => `${SOURCE_LABELS[k] ?? k} ${n}`).join(", ") || "none yet"}</p>

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Most-requested routes (30 days)" />
          <CardBody>
            {overview.topPairs.length ? <ul className="space-y-1 text-sm">{overview.topPairs.map((p) => <li key={p.pair} className="flex justify-between gap-3"><span>{p.pair}</span><span className="tabular text-ink-500">{p.count}{p.missing ? `, ${p.missing} missing` : ""}</span></li>)}</ul> : <p className="text-sm text-ink-600">No lookups yet.</p>}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Requested routes with no data" description="Add these first." />
          <CardBody>
            {overview.missingPairs.length ? <ul className="space-y-1 text-sm">{overview.missingPairs.map((p) => <li key={p.pair} className="flex justify-between gap-3"><span>{p.pair}</span><span className="tabular text-amber-700">{p.missing}</span></li>)}</ul> : <p className="text-sm text-ink-600">No gaps reported.</p>}
          </CardBody>
        </Card>
      </div>

      <Card className="mb-6">
        <CardHeader title="Fare matrix" />
        <CardBody>
          <form method="get" className="mb-4 grid gap-3 sm:grid-cols-5">
            <select name="origin" defaultValue={sp.origin ?? ""} aria-label="From" className="h-10 rounded-xl border border-cream-300 bg-white px-3 text-sm"><option value="">Any origin</option>{zoneOpts.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</select>
            <select name="destination" defaultValue={sp.destination ?? ""} aria-label="To" className="h-10 rounded-xl border border-cream-300 bg-white px-3 text-sm"><option value="">Any destination</option>{zoneOpts.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</select>
            <select name="source" defaultValue={sp.source ?? ""} aria-label="Source" className="h-10 rounded-xl border border-cream-300 bg-white px-3 text-sm"><option value="">Any source</option>{Object.entries(SOURCE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="stale" value="true" defaultChecked={sp.stale === "true"} className="size-4 accent-emerald-700" /> Stale only</label>
            <Button type="submit" size="md" variant="outline">Filter</Button>
          </form>
          <div className="relative overflow-x-auto" tabIndex={0} role="group" aria-label="Table, scrolls sideways on small screens">
            <table className="w-full min-w-[820px] text-sm">
              <thead className="text-left text-xs text-ink-500">
                <tr><th className="py-2">Route</th><th>Mode</th><th>Fare (₦) min / typ / max</th><th>Minutes</th><th>Peak</th><th>Source</th><th>Verified</th><th><span className="sr-only">Edit</span></th></tr>
              </thead>
              <tbody className="divide-y divide-cream-200">
                {fares.items.map((r) => (
                  <tr key={r._id.toString()}>
                    <td className="py-2 pr-3">{r.originZoneId?.name} to {r.destinationZoneId?.name}</td>
                    <td>{r.mode.replace("_", " ")}</td>
                    <td className="tabular">{r.fareMinNaira.toLocaleString()} / {r.fareTypicalNaira.toLocaleString()} / {r.fareMaxNaira.toLocaleString()}</td>
                    <td className="tabular">{r.durationMinMinutes}–{r.durationMaxMinutes} ({r.durationTypicalMinutes})</td>
                    <td className="tabular">×{r.peakMultiplier}</td>
                    <td>{SOURCE_LABELS[r.dataSource] ?? r.dataSource}</td>
                    <td>{new Date(r.lastVerifiedAt).toLocaleDateString("en-NG")} {isStale(r.lastVerifiedAt) ? <Badge tone="amber">Stale</Badge> : null}</td>
                    <td>
                      <FareDialog
                        zones={zoneOpts}
                        initial={{
                          id: r._id.toString(),
                          originZoneId: r.originZoneId?._id.toString() ?? "",
                          destinationZoneId: r.destinationZoneId?._id.toString() ?? "",
                          mode: r.mode,
                          fareMinNaira: r.fareMinNaira,
                          fareTypicalNaira: r.fareTypicalNaira,
                          fareMaxNaira: r.fareMaxNaira,
                          durationMinMinutes: r.durationMinMinutes,
                          durationTypicalMinutes: r.durationTypicalMinutes,
                          durationMaxMinutes: r.durationMaxMinutes,
                          peakMultiplier: r.peakMultiplier,
                          dataSource: r.dataSource,
                          lastVerifiedAt: new Date(r.lastVerifiedAt).toISOString(),
                        }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!fares.items.length ? <p className="py-6 text-center text-sm text-ink-600">No fares match.</p> : null}
          </div>
          <Pagination page={f.page} pageSize={50} total={fares.total} hrefFor={qs} />
        </CardBody>
      </Card>

      <div className="grid gap-6">
        <Card>
          <CardHeader title="Add a zone" description="Zones are the areas fares run between. Use the approximate centre point." />
          <CardBody><ZoneForm /></CardBody>
        </Card>
        <Card>
          <CardHeader title="Add a workplace" description="Popular destinations shown in the workplace picker. Each maps to a zone." />
          <CardBody><WorkplaceForm zones={zoneOpts} /></CardBody>
        </Card>
      </div>
    </>
  );
}
