import { CalendarCheck } from "lucide-react";
import Link from "next/link";
import { BookingActions } from "@/components/landlord/listing-manager";
import { StatusBadge } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { requirePageActor } from "@/server/auth/current";
import { myViewings } from "@/server/services/viewings";

export const metadata = { title: "Inspections" };

const when = (d: Date) => new Date(d).toLocaleString("en-NG", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" });

export default async function LandlordViewings() {
  const actor = await requirePageActor("landlord");
  const items = await myViewings(actor);
  const now = new Date();
  const upcoming = items.filter((b) => new Date(b.startsAt) >= now && ["requested", "confirmed"].includes(b.status)).reverse();
  const toRecord = items.filter((b) => new Date(b.startsAt) < now && b.status === "confirmed");
  const past = items.filter((b) => !upcoming.includes(b) && !toRecord.includes(b));
  return (
    <>
      <PageHeader title="Inspections" description="Confirm or decline requests, then record whether each inspection took place." />
      {!items.length ? (
        <EmptyState icon={<CalendarCheck className="size-6" />} title="No inspection requests yet" description="Add inspection times on each listing so renters can book." />
      ) : (
        <div className="space-y-8">
          <Group title="Upcoming" items={upcoming} />
          {toRecord.length ? <Group title="Record the outcome" items={toRecord} past /> : null}
          {past.length ? <Group title="Past" items={past.slice(0, 50)} past /> : null}
        </div>
      )}
    </>
  );
}

function Group({ title, items, past }: { title: string; items: Awaited<ReturnType<typeof myViewings>>; past?: boolean }) {
  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold text-ink-900">{title}</h2>
      {items.length ? (
        <ul className="divide-y divide-cream-200 overflow-hidden rounded-2xl border border-cream-300 bg-white">
          {items.map((b) => (
            <li key={b._id.toString()} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="font-semibold text-ink-900">{when(b.startsAt)} <StatusBadge status={b.status} className="ml-1 align-middle" /></p>
                <p className="text-sm text-ink-600">{b.seekerId?.name ?? "Renter"} · <Link href={`/landlord/listings/${b.listingId?._id}`} className="hover:underline">{b.listingId?.title ?? "Listing"}</Link></p>
                {b.note ? <p className="mt-1 text-sm text-ink-700">“{b.note}”</p> : null}
              </div>
              <BookingActions id={b._id.toString()} status={b.status} isLandlord past={Boolean(past) || new Date(b.startsAt) < new Date()} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-600">Nothing here.</p>
      )}
    </section>
  );
}
