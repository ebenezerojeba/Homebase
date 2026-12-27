import { NeighbourhoodEditor } from "@/components/admin/neighbourhood-editor";
import { Card, CardBody, CardHeader, PageHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { LAGOS_LGAS } from "@/lib/lagos";
import { requirePageActor } from "@/server/auth/current";
import { adminListNeighbourhoods } from "@/server/services/locations";
import { forbiddenUnless } from "../permission";

export const metadata = { title: "Locations" };

export default async function LocationsPage() {
  const actor = await requirePageActor("admin");
  forbiddenUnless(actor, "moderation");
  const rows = await adminListNeighbourhoods(actor);
  return (
    <>
      <PageHeader title="Lagos locations" description="The 20 LGAs are fixed. Neighbourhoods power the listing form suggestions and search; rename, move, reorder (lower numbers first) or hide them. Existing listings keep the text they were created with." />
      {!rows.length ? <Alert tone="warning" className="mb-6">The neighbourhood list hasn&apos;t been seeded yet. Run <code>npm run db:migrate</code> (it adds the starter list without touching anything else). Until then, forms use the built-in starter list.</Alert> : null}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {LAGOS_LGAS.map((lga) => (
          <Card key={lga}>
            <CardHeader title={lga} description={`${rows.filter((r) => r.lga === lga && r.active).length} visible`} />
            <CardBody>
              <NeighbourhoodEditor lga={lga} rows={rows.filter((r) => r.lga === lga).map((r) => ({ id: r._id.toString(), lga: r.lga, name: r.name, sortOrder: r.sortOrder, active: r.active }))} />
            </CardBody>
          </Card>
        ))}
      </div>
    </>
  );
}
