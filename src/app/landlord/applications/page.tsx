import { FileCheck } from "lucide-react";
import Link from "next/link";
import { ApplicationActions } from "@/components/landlord/listing-manager";
import { StatusBadge } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { requirePageActor } from "@/server/auth/current";
import { myApplications } from "@/server/services/viewings";

export const metadata = { title: "Applications" };

export default async function LandlordApplications() {
  const actor = await requirePageActor("landlord");
  const items = await myApplications(actor);
  return (
    <>
      <PageHeader title="Applications" description="Renters who'd like to take one of your homes. Accepting doesn't create a tenancy — set one up under Tenancies once you've agreed terms." />
      {items.length ? (
        <ul className="space-y-3">
          {items.map((a) => (
            <li key={a._id.toString()} className="rounded-2xl border border-cream-300 bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-bold text-ink-900">{a.applicantId?.name ?? "Applicant"} <StatusBadge status={a.status} className="ml-1 align-middle" /></p>
                  <p className="text-sm text-ink-600"><Link href={`/landlord/listings/${a.listingId?._id}`} className="hover:underline">{a.listingId?.title}</Link> · applied {new Date(a.createdAt).toLocaleDateString("en-NG", { day: "numeric", month: "short" })}</p>
                </div>
                <ApplicationActions id={a._id.toString()} status={a.status} isLandlord />
              </div>
              <p className="mt-3 whitespace-pre-line text-sm text-ink-800">{a.message}</p>
              <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm text-ink-600">
                <div><dt className="inline font-semibold">Move-in: </dt><dd className="inline">{new Date(a.moveInDate).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" })}</dd></div>
                <div><dt className="inline font-semibold">Occupants: </dt><dd className="inline">{a.occupants}</dd></div>
                {a.occupation ? <div><dt className="inline font-semibold">Occupation: </dt><dd className="inline">{a.occupation}</dd></div> : null}
              </dl>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={<FileCheck className="size-6" />} title="No applications yet" description="When renters apply for one of your listings, they'll appear here." />
      )}
    </>
  );
}
