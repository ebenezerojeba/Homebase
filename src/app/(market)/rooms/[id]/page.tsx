import { ShieldCheck, UserRound } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ReportButton } from "@/components/market/report-button";
import { RoomApplyButton } from "@/components/market/room-share-ui";
import { buttonClass } from "@/components/ui/button";
import { APP_NAME } from "@/lib/brand";
import { AppError } from "@/lib/errors";
import { formatKobo } from "@/lib/money";
import { getActor } from "@/server/auth/current";
import { getRoomShare } from "@/server/services/roommates";
import { BackLink } from "@/components/ui/misc";

const ROOM_TYPE_LABELS: Record<string, string> = { private_room: "Private room", ensuite_room: "Ensuite room", shared_room: "Shared room" };

export const metadata = { title: `Room to share — ${APP_NAME}` };

export default async function RoomPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await getActor();
  const { id } = await params;
  let data: Awaited<ReturnType<typeof getRoomShare>>;
  try {
    data = await getRoomShare(actor, id);
  } catch (e) {
    if (e instanceof AppError && (e.status === 404 || e.status === 400)) notFound();
    throw e;
  }
  const { room: r, owner, institution, isOwner, myApplication } = data;
  return (
    <main id="main" className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <BackLink href="/rooms">Rooms to share</BackLink>
      {r.images.length ? (
        <div className="mt-4 flex snap-x gap-2 overflow-x-auto rounded-3xl">
          {r.images.map((img, i) => (
            <a key={img.id} href={img.url} target="_blank" rel="noopener noreferrer" className="block h-72 w-[min(100%,28rem)] shrink-0 snap-start overflow-hidden rounded-2xl bg-cream-200">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img.url} alt={`Photo ${i + 1} of ${r.title}`} loading={i ? "lazy" : "eager"} className="size-full object-cover" />
            </a>
          ))}
        </div>
      ) : null}
      <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <div>
            <p className="text-sm font-semibold text-emerald-700">{ROOM_TYPE_LABELS[r.roomType]}</p>
            <h1 className="text-4xl font-bold leading-[1.02] tracking-[-0.02em] text-ink-900 sm:text-5xl">{r.title}</h1>
            <p className="text-ink-600">{r.address.neighbourhood}, {r.address.lga}, {r.address.city}, {r.address.state}{institution ? `, near ${institution}` : ""}</p>
          </div>
          <p className="whitespace-pre-line leading-relaxed text-ink-700">{r.description}</p>
          {r.sharedFacilities.length ? <Block title="Shared facilities" items={r.sharedFacilities} /> : null}
          {r.houseRules.length ? <Block title="House rules" items={r.houseRules} /> : null}
          {r.preferences ? <div><h2 className="font-bold text-ink-900">Looking for</h2><p className="mt-1 text-ink-700">{r.preferences}</p></div> : null}
          <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800"><ShieldCheck className="size-4" aria-hidden /> The person offering this room confirmed {r.authorisation === "landlord_authorised" ? "their landlord agreed to sharing" : "their tenancy agreement allows sharing"}. Ask to see it before paying anything.</p>
        </div>
        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <div className="space-y-3 rounded-2xl border border-cream-300 bg-white p-5 shadow-card">
            <p className="tabular text-3xl font-extrabold text-ink-900">{formatKobo(r.contributionKobo).replace(/\.00$/, "")}<span className="text-base font-semibold text-ink-500"> /{r.contributionPeriod === "monthly" ? "month" : "year"}</span></p>
            <p className="text-sm text-ink-600">Available {new Date(r.availableFrom) <= new Date() ? "now" : `from ${new Date(r.availableFrom).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" })}`}</p>
            {isOwner ? (
              <Link href="/tenant/rooms" className={buttonClass("primary", "md", "w-full")}>Manage this room</Link>
            ) : !actor ? (
              <Link href={`/login?next=/rooms/${id}`} className={buttonClass("primary", "md", "w-full")}>Sign in to ask about it</Link>
            ) : actor.role !== "tenant" ? (
              <p className="text-sm text-ink-600">Use a renter account to ask about rooms.</p>
            ) : myApplication && myApplication.status === "submitted" ? (
              <p className="text-sm font-semibold text-ink-700">You&apos;ve asked about this room. Waiting for a reply.</p>
            ) : (
              <RoomApplyButton roomShareId={id} />
            )}
          </div>
          {owner ? (
            <div className="flex items-center gap-3 rounded-2xl border border-cream-300 bg-white p-5">
              <span className="grid size-10 place-items-center rounded-full bg-ink-900 text-white"><UserRound className="size-5" aria-hidden /></span>
              <div>
                <p className="font-bold text-ink-900">{owner.displayName}</p>
                <p className="text-xs text-ink-500">On {APP_NAME} since {new Date(owner.memberSince).getFullYear()}{owner.identityVerified ? ", identity verified" : ""}</p>
              </div>
            </div>
          ) : null}
          {!isOwner ? <ReportButton targetType="room_share" targetId={id} label="Report this room" signedIn={Boolean(actor)} /> : null}
        </aside>
      </div>
    </main>
  );
}

function Block({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <h2 className="font-bold text-ink-900">{title}</h2>
      <ul className="mt-2 flex flex-wrap gap-2">{items.map((i) => <li key={i} className="rounded-full bg-white px-3 py-1 text-sm text-ink-700 ring-1 ring-cream-300">{i}</li>)}</ul>
    </div>
  );
}
