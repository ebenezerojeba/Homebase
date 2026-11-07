import Link from "next/link";
import { Card, CardBody, CardHeader, PageHeader } from "@/components/ui/card";
import { ImportPanel } from "@/components/market/import-panel";
import { requirePageActor } from "@/server/auth/current";
import { recentImports } from "@/server/services/listing-import";
import { ImportColumns } from "@/components/market/import-columns";
import { forbiddenUnless } from "../../permission";

export const metadata = { title: "Bulk import" };


export default async function AdminImport() {
  const actor = await requirePageActor("admin");
  forbiddenUnless(actor, "moderation");
  const batches = await recentImports(actor);
  return (
    <>
      <PageHeader
        title="Bulk import"
        description="Import genuine listings collected from landlords and verified partners. Every row must name the landlord's Homebase account. Rows are checked before anything is saved, and valid rows become drafts."
        back={<Link href="/admin/listings" className="text-sm font-semibold text-ink-500 hover:text-ink-900">← Listings</Link>}
      />
      <div className="max-w-5xl space-y-6">
        <ImportColumns admin />
        <Card>
          <CardBody><ImportPanel showLandlordColumn /></CardBody>
        </Card>
        <Card>
          <CardHeader title="Recent imports" />
          <CardBody>
            {batches.length ? (
              <ul className="divide-y divide-cream-200 text-sm">
                {batches.map((b) => (
                  <li key={b._id.toString()} className="py-2">
                    <span className="font-semibold text-ink-900">{b.fileName}</span> · {b.createdCount} created, {b.errorCount} skipped · <span className="text-ink-500">{new Date(b.createdAt).toLocaleString("en-NG")}</span>
                    {b.channel === "partner_import" ? <span className="text-xs text-ink-500"> · partner</span> : null}
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-ink-500">No imports yet.</p>}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
