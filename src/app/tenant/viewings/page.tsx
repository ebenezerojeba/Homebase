import { CalendarCheck } from "lucide-react";
import Link from "next/link";
import { ApplicationActions, BookingActions } from "@/components/landlord/listing-manager";
import { StatusBadge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { requirePageActor } from "@/server/auth/current";
import { myApplications, myViewings } from "@/server/services/viewings";

export const metadata = { title: "Inspections & applications" };

const when = (d: Date) => new Date(d).toLocaleString("en-NG", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" });

export default async function SeekerViewings() {
  const actor = await requirePageActor("tenant");
  const [viewings, applications] = await Promise.all([myViewings(actor), myApplications(actor)]);
  const now = new Date();
  return (
    <>
      <PageHeader title="Inspections & applications" description="The exact address appears on the listing once the landlord confirms your inspection." />
      <section className="mb-10">
        <h2 className="mb-3 text-lg font-semibold text-ink-900">Inspections</h2>
        {viewings.length ? (
          <ul className="divide-y divide-cream-200 overflow-hidden rounded-2xl border border-cream-300 bg-white">
            {viewings.map((b) => (
              <li key={b._id.toString()} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-semibold text-ink-900">{when(b.startsAt)} <StatusBadge status={b.status} className="ml-1 align-middle" /></p>
                  <p className="text-sm text-ink-600"><Link href={`/homes/${b.listingId?._id}`} className="hover:underline">{b.listingId?.title ?? "Listing"}</Link> · {b.listingId?.address?.neighbourhood}</p>
                  {b.reason ? <p className="mt-1 text-sm text-ink-700">{b.reason}</p> : null}
                </div>
                <BookingActions id={b._id.toString()} status={b.status} isLandlord={false} past={new Date(b.startsAt) < now} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={<CalendarCheck className="size-6" />} title="No inspections booked" description="Open a home you like and choose “Book inspection”." action={<ButtonLink href="/homes">Find a home</ButtonLink>} />
        )}
      </section>
      <section>
        <h2 className="mb-3 text-lg font-semibold text-ink-900">Applications</h2>
        {applications.length ? (
          <ul className="divide-y divide-cream-200 overflow-hidden rounded-2xl border border-cream-300 bg-white">
            {applications.map((a) => (
              <li key={a._id.toString()} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-semibold text-ink-900"><Link href={`/homes/${a.listingId?._id}`} className="hover:underline">{a.listingId?.title ?? "Listing"}</Link> <StatusBadge status={a.status} className="ml-1 align-middle" /></p>
                  <p className="text-sm text-ink-600">Applied {new Date(a.createdAt).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" })}</p>
                  {a.decisionNote ? <p className="mt-1 text-sm text-ink-700">Landlord: {a.decisionNote}</p> : null}
                </div>
                <ApplicationActions id={a._id.toString()} status={a.status} isLandlord={false} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-600">You haven&apos;t applied for any homes yet.</p>
        )}
      </section>
    </>
  );
}
