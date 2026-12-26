import { LAUNCH_STATES } from "@/lib/launch";
import { redirect } from "next/navigation";
import { RoomShareForm } from "@/components/market/room-share-ui";
import { getActor } from "@/server/auth/current";
import { connectDb } from "@/server/db";
import { CommuteZone, Institution } from "@/server/models";

export const metadata = { title: "Offer a room", robots: { index: false } };

export default async function NewRoomPage() {
  const actor = await getActor();
  if (!actor) redirect("/login?next=/rooms/new");
  if (actor.role !== "tenant") redirect("/rooms");
  await connectDb();
  const [zones, insts] = await Promise.all([CommuteZone.find({}).sort({ name: 1 }).select("name").lean(), Institution.find({ state: { $in: LAUNCH_STATES } }).sort({ shortName: 1 }).select("shortName").lean()]);
  return (
    <main id="main" className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      <div>
        <h1 className="text-4xl font-bold leading-[1.02] tracking-[-0.02em] text-ink-900 sm:text-5xl">Offer a room</h1>
        <p className="text-sm text-ink-600">Share your home and split the rent. You&apos;ll add photos on the next step; rooms go live once they have at least two.</p>
      </div>
      <RoomShareForm zones={zones.map((z) => ({ id: z._id.toString(), name: z.name }))} institutions={insts.map((i) => ({ id: i._id.toString(), name: i.shortName }))} />
    </main>
  );
}
