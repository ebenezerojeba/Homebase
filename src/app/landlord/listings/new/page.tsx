import Link from "next/link";
import { ListingForm } from "@/components/landlord/listing-form";
import { PageHeader } from "@/components/ui/card";
import { requirePageActor } from "@/server/auth/current";
import { connectDb } from "@/server/db";
import { CommuteZone } from "@/server/models";

export const metadata = { title: "New listing" };

export default async function NewListing() {
  await requirePageActor("landlord");
  await connectDb();
  const zones = await CommuteZone.find({}).sort({ name: 1 }).select("name").lean();
  return (
    <>
      <PageHeader title="New listing" description="Saved as a draft. You'll add photos next, then submit for publishing." back={<Link href="/landlord/listings" className="text-sm font-semibold text-ink-500 hover:text-ink-900">← Listings</Link>} />
      <div className="max-w-3xl">
        <ListingForm zones={zones.map((z) => ({ id: z._id.toString(), name: z.name }))} />
      </div>
    </>
  );
}
