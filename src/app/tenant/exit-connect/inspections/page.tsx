import Link from "next/link";
import { InspectionList } from "@/components/exit/lists";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { Pagination } from "@/components/ui/misc";
import { requirePageActor } from "@/server/auth/current";
import { exitInspectionQuery, listInspections } from "@/server/services/exit-inspections";

export const metadata = { title: "My visits" };

export default async function MyVisits({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const actor = await requirePageActor("tenant");
  const q = exitInspectionQuery.safeParse({ box: "visiting", page: (await searchParams).page });
  const r = await listInspections(actor, q.success ? q.data : exitInspectionQuery.parse({}));
  return (
    <>
      <PageHeader title="My visits" description="Homes you've asked to see before they're empty." back={<Link href="/tenant/exit-connect" className="text-sm font-semibold text-emerald-700 underline underline-offset-4">Moving out</Link>} />
      {r.items.length ? <InspectionList items={r.items} party="seeker" now={new Date().getTime()} /> : <EmptyState title="No visits yet" description="Open a home its landlord has approved, then choose “Request Inspection”." action={<ButtonLink href="/exit-connect">Browse upcoming vacancies</ButtonLink>} />}
      <Pagination page={r.page} pageSize={20} total={r.total} hrefFor={(p) => `/tenant/exit-connect/inspections?page=${p}`} />
    </>
  );
}
