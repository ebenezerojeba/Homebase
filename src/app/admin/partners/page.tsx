import { AdminAction } from "@/components/admin/admin-action";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader, PageHeader } from "@/components/ui/card";
import { requirePageActor } from "@/server/auth/current";
import { PARTNER_KIND_LABELS, partnerQueue } from "@/server/services/partners";
import { forbiddenUnless } from "../permission";

export const metadata = { title: "Property partners" };

export default async function PartnersPage() {
  const actor = await requirePageActor("admin");
  forbiddenUnless(actor, "verification");
  const rows = await partnerQueue(actor);
  return (
    <>
      <PageHeader title="Property partners" description="Estate owners, developers and property managers who can import their own inventory. Check the company is real (for example on the CAC public search) and that this person represents it before approving." />
      <Card>
        <CardHeader title={`Applications (${rows.length})`} />
        <CardBody>
          {rows.length ? (
            <ul className="divide-y divide-cream-200">
              {rows.map((u) => (
                <li key={u._id.toString()} className="flex flex-col gap-3 py-3 lg:flex-row lg:items-start lg:justify-between">
                  <div className="text-sm">
                    <p className="font-bold text-ink-900">{u.partner!.company} <StatusBadge status={u.partner!.status} className="ml-1 align-middle" /></p>
                    <p className="text-ink-600">{PARTNER_KIND_LABELS[u.partner!.kind]}{u.partner!.registrationNumber ? ` · RC ${u.partner!.registrationNumber}` : ""}</p>
                    <p className="text-ink-500">{u.name} · {u.email}{u.phone ? ` · ${u.phone}` : ""} · {u.identityVerifiedAt ? "ID verified" : "ID not verified"}</p>
                    {u.partner!.note ? <p className="mt-1 text-xs text-ink-600">{u.partner!.note}</p> : null}
                    {u.partner!.decisionNote ? <p className="mt-1 text-xs text-ink-500">Decision note: {u.partner!.decisionNote}</p> : null}
                  </div>
                  {u.partner!.status === "pending" ? (
                    <div className="flex shrink-0 gap-2">
                      <AdminAction url={`/api/admin/partners/${u._id}`} body={{ decision: "approved" }} label="Approve" variant="primary" noteLabel="What you checked" />
                      <AdminAction url={`/api/admin/partners/${u._id}`} body={{ decision: "rejected" }} label="Decline" variant="danger" noteLabel="Reason (sent to the applicant)" noteRequired />
                    </div>
                  ) : u.partner!.status === "approved" ? (
                    <AdminAction url={`/api/admin/partners/${u._id}`} body={{ decision: "rejected" }} label="Revoke" variant="danger" noteLabel="Reason (sent to the partner)" noteRequired />
                  ) : null}
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-ink-500">No partner applications yet.</p>}
        </CardBody>
      </Card>
    </>
  );
}
