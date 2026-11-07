import { PartnerForm } from "@/components/landlord/partner-form";
import { ImportColumns } from "@/components/market/import-columns";
import { ImportPanel } from "@/components/market/import-panel";
import { Card, CardBody, CardHeader, PageHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { requirePageActor } from "@/server/auth/current";
import { recentImports } from "@/server/services/listing-import";
import { PARTNER_KIND_LABELS, myPartnerStatus } from "@/server/services/partners";

export const metadata = { title: "Property partner" };

export default async function PartnerPage() {
  const actor = await requirePageActor("landlord");
  const partner = await myPartnerStatus(actor);
  const batches = partner?.status === "approved" ? await recentImports(actor) : [];
  return (
    <>
      <PageHeader title="Property partner" description="For estate owners, developers and property managers with several properties. Approved partners can import their inventory from a spreadsheet and are shown by company name on their listings." />
      {partner?.status === "approved" ? (
        <div className="max-w-5xl space-y-6">
          <Alert tone="success" title={`${partner.company} is an approved partner`}>{PARTNER_KIND_LABELS[partner.kind]}. Imported rows become drafts in Listings; add genuine photos to each and submit when ready.</Alert>
          <ImportColumns admin={false} />
          <Card><CardBody><ImportPanel showLandlordColumn={false} /></CardBody></Card>
          {batches.length ? (
            <Card>
              <CardHeader title="Your imports" />
              <CardBody>
                <ul className="divide-y divide-cream-200 text-sm">
                  {batches.map((b) => <li key={b._id.toString()} className="py-2"><span className="font-semibold">{b.fileName}</span> · {b.createdCount} created, {b.errorCount} skipped · <span className="text-ink-500">{new Date(b.createdAt).toLocaleString("en-NG")}</span></li>)}
                </ul>
              </CardBody>
            </Card>
          ) : null}
        </div>
      ) : (
        <div className="max-w-3xl space-y-6">
          {partner?.status === "pending" ? <Alert tone="info" title="Application received">We&apos;re checking {partner.company}. You&apos;ll get a notification when it&apos;s decided.</Alert> : null}
          {partner?.status === "rejected" ? <Alert tone="error" title="Not approved">{partner.decisionNote ?? "Contact support for details."} You can apply again with more information.</Alert> : null}
          {partner?.status !== "pending" ? (
            <Card>
              <CardHeader title="Apply" description="We check the company and your role before approving. Individual landlords don't need this; just add listings one by one." />
              <CardBody><PartnerForm /></CardBody>
            </Card>
          ) : null}
        </div>
      )}
    </>
  );
}
