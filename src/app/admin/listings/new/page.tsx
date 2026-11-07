import Link from "next/link";
import { ListingForm } from "@/components/landlord/listing-form";
import { PageHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { requirePageActor } from "@/server/auth/current";
import { connectDb } from "@/server/db";
import { CommuteZone } from "@/server/models";
import { neighbourhoodsByLga } from "@/server/services/locations";
import { forbiddenUnless } from "../../permission";

export const metadata = { title: "Add a listing" };

export default async function AdminNewListing() {
  const actor = await requirePageActor("admin");
  forbiddenUnless(actor, "moderation");
  await connectDb();
  const [zones, neighbourhoods] = await Promise.all([CommuteZone.find({}).sort({ name: 1 }).select("name").lean(), neighbourhoodsByLga()]);
  return (
    <>
      <PageHeader title="Add a listing" description="For genuine properties collected from landlords and verified partners." back={<Link href="/admin/listings" className="text-sm font-semibold text-ink-500 hover:text-ink-900">← Listings</Link>} />
      <Alert tone="info" className="mb-6 max-w-3xl">
        Enter only what the landlord or their authorised representative told you. Don&apos;t estimate prices, add amenities you haven&apos;t confirmed or use photos from other websites. The listing is saved as the landlord&apos;s draft; publish it only after recording a contact check.
      </Alert>
      <div className="max-w-3xl">
        <ListingForm mode="admin" zones={zones.map((z) => ({ id: z._id.toString(), name: z.name }))} neighbourhoods={neighbourhoods} />
      </div>
    </>
  );
}
