import { LAUNCH_STATES } from "@/lib/launch";
import { BedSingle } from "lucide-react";
import Link from "next/link";
import { RoomApplicationActions, RoomPhotos, RoomShareForm, RoomStatusButtons } from "@/components/market/room-share-ui";
import { StatusBadge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader, PageHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { formatKobo } from "@/lib/money";
import { requirePageActor } from "@/server/auth/current";
import { connectDb } from "@/server/db";
import { CommuteZone, Institution } from "@/server/models";
import { imageUrls } from "@/server/services/listings";
import { myRoomShares } from "@/server/services/roommates";

export const metadata = { title: "Room sharing" };

export default async function TenantRooms({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const actor = await requirePageActor("tenant");
  const { edit } = await searchParams;
  const { mine, incoming, outgoing } = await myRoomShares(actor);
  const thumbs = await imageUrls(mine.flatMap((r) => r.imageAssetIds), 240);
  await connectDb();
  const editing = edit ? mine.find((r) => r._id.toString() === edit) : null;
  const [zones, insts] = editing ? await Promise.all([CommuteZone.find({}).sort({ name: 1 }).select("name").lean(), Institution.find({ state: { $in: LAUNCH_STATES } }).sort({ shortName: 1 }).select("shortName").lean()]) : [[], []];

  return (
    <>
      <PageHeader title="Room sharing" description="Rooms you're offering, and rooms you've asked about." actions={<ButtonLink href="/rooms/new">Offer a room</ButtonLink>} />
      {editing ? (
        <Card className="mb-6">
          <CardHeader title={`Edit: ${editing.title}`} action={<Link href="/tenant/rooms" className="text-sm font-semibold text-ink-500">Cancel</Link>} />
          <CardBody>
            <RoomShareForm
              id={editing._id.toString()}
              zones={zones.map((z) => ({ id: z._id.toString(), name: z.name }))}
              institutions={insts.map((i) => ({ id: i._id.toString(), name: i.shortName }))}
              initial={{
                title: editing.title,
                description: editing.description,
                roomType: editing.roomType,
                contributionNaira: String(Math.round(editing.contributionKobo / 100)),
                contributionPeriod: editing.contributionPeriod,
                state: editing.address.state,
                city: editing.address.city,
                lga: editing.address.lga,
                neighbourhood: editing.address.neighbourhood,
                commuteZoneId: editing.commuteZoneId?.toString() ?? "",
                institutionId: editing.institutionId?.toString() ?? "",
                sharedFacilities: editing.sharedFacilities.join(", "),
                houseRules: editing.houseRules.join(", "),
                availableFrom: new Date(editing.availableFrom).toISOString().slice(0, 10),
                preferences: editing.preferences ?? "",
                authorisation: editing.authorisation,
              }}
            />
          </CardBody>
        </Card>
      ) : null}

      <section className="mb-8 space-y-4">
        <h2 className="text-lg font-semibold text-ink-900">Rooms you&apos;re offering</h2>
        {mine.length ? (
          mine.map((r) => (
            <Card key={r._id.toString()}>
              <CardBody className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-bold text-ink-900"><Link href={`/rooms/${r._id}`} className="hover:underline">{r.title}</Link> <StatusBadge status={r.status} className="ml-1 align-middle" /></p>
                    <p className="tabular text-sm text-ink-600">{formatKobo(r.contributionKobo).replace(/\.00$/, "")}/{r.contributionPeriod === "monthly" ? "mo" : "yr"} · {r.address.neighbourhood} · {r.stats.views} views</p>
                    {r.flags.length ? <p className="text-xs font-semibold text-amber-700">Under review by our safety team</p> : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/tenant/rooms?edit=${r._id}`} className="text-sm font-semibold text-emerald-700 hover:underline">Edit</Link>
                    <RoomStatusButtons id={r._id.toString()} status={r.status} photos={r.imageAssetIds.length} />
                  </div>
                </div>
                {r.imageAssetIds.length ? (
                  <div className="flex gap-2 overflow-x-auto">
                    {r.imageAssetIds.map((a) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={a.toString()} src={thumbs.get(a.toString()) ?? `/api/assets/${a}`} alt="" className="h-16 w-24 shrink-0 rounded-lg object-cover" />
                    ))}
                  </div>
                ) : null}
                {r.imageAssetIds.length < 12 ? <RoomPhotos roomShareId={r._id.toString()} count={r.imageAssetIds.length} /> : null}
                {r.status !== "published" && r.imageAssetIds.length < 2 ? <p className="text-xs text-ink-500">Add at least 2 photos to publish.</p> : null}
              </CardBody>
            </Card>
          ))
        ) : (
          <EmptyState icon={<BedSingle className="size-6" />} title="You're not offering a room" description="If your landlord allows sharing, list a spare room and split the rent." />
        )}
      </section>

      {incoming.length ? (
        <Card className="mb-8">
          <CardHeader title="Requests for your rooms" />
          <CardBody>
            <ul className="divide-y divide-cream-200">
              {incoming.map((a) => (
                <li key={a._id.toString()} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div>
                    <p className="font-semibold text-ink-900">{a.applicantId?.name?.split(" ")[0] ?? "Someone"} · <span className="font-normal text-ink-600">{a.roomShareId?.title}</span> <StatusBadge status={a.status} className="ml-1 align-middle" /></p>
                    <p className="mt-1 text-sm text-ink-700">{a.message}</p>
                  </div>
                  {a.status === "submitted" ? <RoomApplicationActions id={a._id.toString()} owner /> : null}
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      ) : null}

      <Card>
        <CardHeader title="Rooms you've asked about" />
        <CardBody>
          {outgoing.length ? (
            <ul className="divide-y divide-cream-200">
              {outgoing.map((a) => (
                <li key={a._id.toString()} className="flex items-center justify-between gap-3 py-3">
                  <p className="text-sm"><Link href={`/rooms/${a.roomShareId?._id}`} className="font-semibold text-ink-900 hover:underline">{a.roomShareId?.title ?? "Room"}</Link> <StatusBadge status={a.status} className="ml-1 align-middle" /></p>
                  {a.status === "submitted" ? <RoomApplicationActions id={a._id.toString()} owner={false} /> : null}
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-ink-600">None yet. <Link href="/rooms" className="font-semibold text-emerald-700 hover:underline">Browse rooms</Link></p>}
        </CardBody>
      </Card>
    </>
  );
}
