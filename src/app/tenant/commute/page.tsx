import Link from "next/link";
import { CommuteProfileForm } from "@/components/market/commute-profile-form";
import { Card, CardBody, CardHeader, PageHeader } from "@/components/ui/card";
import { requirePageActor } from "@/server/auth/current";
import { filterOptions } from "@/server/services/market-ui";

export const metadata = { title: "Commute & budget" };

export default async function CommutePage() {
  const actor = await requirePageActor("tenant");
  const opts = await filterOptions(actor);
  return (
    <>
      <PageHeader title="Commute & budget" description="Set where you work once and every home shows its true monthly cost: rent + utilities + commute." />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <Card>
          <CardBody><CommuteProfileForm places={{ zones: opts.zones, workplaces: opts.workplaces }} /></CardBody>
        </Card>
        <Card>
          <CardHeader title="Use it" />
          <CardBody className="space-y-2 text-sm">
            <Link href="/homes?sort=true_cost" className="block font-semibold text-emerald-700 hover:underline">Homes sorted by true cost →</Link>
            <Link href="/tenant/saved" className="block font-semibold text-emerald-700 hover:underline">Rank my saved homes →</Link>
            <Link href="/tools/true-cost-calculator" className="block font-semibold text-emerald-700 hover:underline">Calculator for any home →</Link>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
