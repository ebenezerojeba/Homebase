import { Check, CircleDashed, Lock, MapPin } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { cache } from "react";
import { CostPlanner } from "@/components/exit/cost-planner";
import { ApprovalBadge, ExitStatusBadge, LandlordIdBadge, VacancyTag } from "@/components/exit/labels";
import { SeekerActions } from "@/components/exit/seeker-actions";
import { MobileActionBar } from "@/components/market/mobile-action-bar";
import { PhotoGallery } from "@/components/market/photo-gallery";
import { ReportButton } from "@/components/market/report-button";
import { ShareButton } from "@/components/market/share-button";
import { buttonClass } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { APP_NAME } from "@/lib/brand";
import { diffDays, formatDate, todayInBusinessTz } from "@/lib/dates";
import { APPROVAL_LABELS, EXIT_CATEGORY_LABELS, EXIT_ROOM_LABELS, WEEKDAYS } from "@/lib/exit-connect";
import { AppError } from "@/lib/errors";
import { CATEGORY_LABELS, FACILITY_LABELS, type ListingCategory, type ListingFacility } from "@/lib/marketplace";
import { formatKobo } from "@/lib/money";
import { label } from "@/lib/nigeria";
import { getActor } from "@/server/auth/current";
import { getPublicExit, recordExitView } from "@/server/services/exit-listings";

const load = cache(async (id: string) => {
  const actor = await getActor();
  try {
    return { actor, data: await getPublicExit(id, actor) };
  } catch (e) {
    if (e instanceof AppError && (e.status === 404 || e.status === 400)) return { actor, data: null };
    throw e;
  }
});

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { data } = await load((await params).id);
  if (!data) return { title: `Listing not found — ${APP_NAME}` };
  const l = data.listing;
  return {
    title: `${l.title}, ${l.address.neighbourhood} — ${APP_NAME}`,
    description: l.description.slice(0, 160),
    robots: l.canEnquire ? undefined : { index: false },
    openGraph: l.images[0] ? { images: [{ url: l.images[0].url }] } : undefined,
  };
}

const naira = (k: number) => formatKobo(k).replace(/\.00$/, "");
const h2 = "text-2xl font-bold tracking-[-0.01em] text-ink-900";
const time = (t: string) => new Date(`2000-01-01T${t}:00Z`).toLocaleTimeString("en-NG", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });

export default async function ExitListingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { actor, data } = await load(id);
  if (!data) notFound();
  const { listing: l, owner, viewer } = data;
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  if (!viewer.party) after(() => recordExitView(l.id, actor, ip).catch(() => undefined));
  const today = todayInBusinessTz();
  const pending = l.status === "pending_landlord_approval";
  const first = owner?.displayName ?? "The owner";
  const manage = viewer.party === "owner" ? `/tenant/exit-connect/${l.id}` : viewer.party === "landlord" ? `/landlord/exit-connect/${l.id}` : viewer.party === "admin" ? "/admin/exit-connect" : null;
  const closed = l.paused ? "This listing is paused." : l.status === "reserved" ? "The landlord has chosen someone for this home. It may open again if that falls through." : l.status === "occupied" ? "This home has been taken." : ["withdrawn", "expired", "draft", "landlord_rejected"].includes(l.status) ? "This home is no longer listed." : null;

  return (
    <main id="main" className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <nav className="mb-5 text-sm text-ink-600" aria-label="Breadcrumb">
        <Link href="/exit-connect" className="hover:text-ink-900 hover:underline">Upcoming vacancies</Link> <span aria-hidden>/</span>{" "}
        <Link href={`/exit-connect?lga=${encodeURIComponent(l.address.lga)}`} className="hover:text-ink-900 hover:underline">{l.address.lga}</Link>
      </nav>

      <header className="mb-6 space-y-3">
        <div className="flex flex-wrap gap-2">
          <VacancyTag availableFrom={l.availableFrom} />
          <ApprovalBadge level={l.approvalLevel} />
          {l.checks.landlordIdentity ? <LandlordIdBadge /> : null}
          {l.status === "reserved" || l.status === "occupied" ? <ExitStatusBadge status={l.status} /> : null}
        </div>
        <h1 className="max-w-[24ch] text-4xl font-bold leading-[1.02] tracking-[-0.02em] text-ink-900 sm:text-5xl">{l.title}</h1>
        <p className="flex items-center gap-1.5 text-ink-700"><MapPin className="size-4 shrink-0" aria-hidden />{l.address.line1 ? `${l.address.line1}, ` : ""}{l.address.neighbourhood}, {l.address.lga}, {l.address.state}</p>
        {l.addressHidden ? <p className="flex items-center gap-1.5 text-sm text-ink-600"><Lock className="size-4 shrink-0" aria-hidden /> You&apos;ll get the street address once a visit is confirmed.</p> : null}
      </header>

      {closed ? <Alert tone="info" className="mb-6" title={closed} /> : null}
      <PhotoGallery images={l.images.map((i) => ({ ...i, caption: null, tag: "other" }))} title={l.title} />

      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_380px] lg:gap-14">
        <div className="min-w-0 space-y-12">
          <Availability availableFrom={new Date(l.availableFrom)} publishedAt={l.publishedAt ? new Date(l.publishedAt) : null} today={today} approved={!pending} />

          <section aria-labelledby="about">
            <h2 id="about" className={h2}>{l.type === "room_replacement" ? "About the room" : "About this home"}</h2>
            <p className="mt-1 text-sm font-semibold text-ink-600">{EXIT_CATEGORY_LABELS[l.type]}. {CATEGORY_LABELS[l.category as ListingCategory] ?? label(l.category)}, {l.bedrooms} bedroom{l.bedrooms === 1 ? "" : "s"}, {l.bathrooms} bathroom{l.bathrooms === 1 ? "" : "s"}, {label(l.furnishing).toLowerCase()}</p>
            <p className="mt-3 max-w-prose whitespace-pre-line leading-relaxed text-ink-700">{l.description}</p>
          </section>

          {l.room ? (
            <section aria-labelledby="living">
              <h2 id="living" className={h2}>Living there</h2>
              <dl className="mt-3 grid gap-x-10 border-t border-cream-300 sm:grid-cols-2">
                {([["Room", EXIT_ROOM_LABELS[l.room.roomType]], ["People there now", String(l.room.currentOccupants)], ["Most people allowed", String(l.room.maxOccupants)], ["Shared spaces", l.room.sharedSpaces.join(", ") || "None"]] as const).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4 border-b border-cream-300 py-2.5"><dt className="text-ink-600">{k}</dt><dd className="text-right font-semibold text-ink-900">{v}</dd></div>
                ))}
              </dl>
              {l.room.houseRules.length ? <Bullets title="House rules" items={l.room.houseRules} /> : null}
              {l.room.preferences.length ? <Bullets title="Works best for someone who fits" items={l.room.preferences} /> : null}
            </section>
          ) : null}

          <section aria-labelledby="amenities">
            <h2 id="amenities" className={h2}>Amenities</h2>
            {l.amenities.length ? (
              <ul className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 text-ink-900 sm:grid-cols-3">
                {l.amenities.map((a) => <li key={a} className="flex items-center gap-2 py-1"><Check className="size-4 shrink-0 text-emerald-700" aria-hidden />{FACILITY_LABELS[a as ListingFacility] ?? a}</li>)}
              </ul>
            ) : <p className="mt-2 text-ink-600">None listed. Ask about power, water and security before you visit.</p>}
            <p className="mt-3 text-sm text-ink-600">As described by the person living there. Check them when you visit.</p>
          </section>

          <section aria-labelledby="costs" className="rounded-2xl bg-lagoon-100 p-5 sm:p-7">
            <h2 id="costs" className={h2}>What you pay to move in</h2>
            <dl className="mt-4 divide-y divide-ink-900/15">
              {l.breakdown.lines.map((x) => <div key={x.label} className="flex justify-between gap-4 py-2.5"><dt className="text-ink-700">{x.label}</dt><dd className="tabular font-semibold text-ink-900">{formatKobo(x.amountKobo)}</dd></div>)}
              {l.noAgencyFee ? <div className="flex justify-between gap-4 py-2.5"><dt className="text-ink-700">Agency fee</dt><dd className="font-bold text-emerald-700">₦0, confirmed by the owner</dd></div> : null}
              <div className="flex items-baseline justify-between gap-4 pt-3"><dt className="font-bold text-ink-900">Total to move in</dt><dd className="tabular display text-2xl font-bold text-ink-900">{formatKobo(l.breakdown.totalKobo)}</dd></div>
            </dl>
            <h3 className="mt-6 border-t border-ink-900/15 pt-5 font-bold text-ink-900">Who charges you</h3>
            <dl className="mt-2 space-y-1.5 text-sm">
              {l.fees.map((f) => <div key={f.who} className="grid sm:grid-cols-[8rem_1fr]"><dt className="font-semibold text-ink-900">{f.who}</dt><dd className={f.charged === null ? "text-amber-700" : "text-ink-700"}>{f.text}</dd></div>)}
            </dl>
            <CostPlanner annualRentKobo={l.annualRentKobo} oneOffKobo={Math.max(0, l.breakdown.totalKobo - l.rentKobo)} maxPeople={l.room?.maxOccupants ?? Math.max(2, l.bedrooms * 2)} />
          </section>

          {l.videos.length ? (
            <section aria-labelledby="video" className="space-y-4">
              <h2 id="video" className={h2}>Video</h2>
              {l.videos.map((v, i) => <div key={v} className="aspect-video overflow-hidden rounded-2xl bg-lagoon-950"><iframe src={v} title={`Video ${i + 1} of ${l.title}`} className="size-full" loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" referrerPolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-presentation" /></div>)}
            </section>
          ) : null}

          {l.neighbourhoodNotes ? (
            <section aria-labelledby="area">
              <h2 id="area" className={h2}>Living in {l.address.neighbourhood}</h2>
              <p className="mt-3 max-w-prose whitespace-pre-line leading-relaxed text-ink-700">{l.neighbourhoodNotes}</p>
              <p className="mt-2 text-sm text-ink-600">{first}&apos;s own experience, not checked by Homebase.</p>
            </section>
          ) : null}
        </div>

        <aside id="contact" className="scroll-mt-20 space-y-8 lg:sticky lg:top-24 lg:self-start">
          <div className="overflow-hidden rounded-2xl border-2 border-ink-900 bg-white">
            <div className="p-5">
              <p className="tabular display text-4xl font-bold tracking-[-0.02em] text-ink-900">{naira(l.rentKobo)}</p>
              <p className="text-ink-600">{l.rentPeriod === "annual" ? "a year" : `a month, ${naira(l.annualRentKobo)} a year`}</p>
              <p className="tabular mt-2 text-sm text-ink-700">{naira(l.breakdown.totalKobo)} in total to move in</p>
            </div>
            {pending ? (
              <div className="border-y border-amber-700/25 bg-amber-50 px-5 py-4 text-sm">
                <p className="font-bold text-amber-700">{APPROVAL_LABELS.pending.label}</p>
                <p className="mt-0.5 text-ink-800">{APPROVAL_LABELS.pending.help}</p>
              </div>
            ) : null}
            <div className={pending ? "p-5" : "border-t border-cream-300 p-5"}>
              {manage ? <Link href={manage} className={buttonClass("primary", "lg", "w-full")}>Manage this listing</Link> : (
                <SeekerActions
                  id={l.id}
                  title={l.title}
                  signedInAs={actor?.role ?? null}
                  canEnquire={l.canEnquire}
                  canInspect={l.canInspect}
                  approvalPending={pending}
                  windows={l.inspectionWindows.map((w) => ({ day: w.day, from: w.from, to: w.to }))}
                  enquiry={viewer.enquiry}
                  inspection={viewer.inspection ? { status: viewer.inspection.status, startsAt: new Date(viewer.inspection.startsAt).toISOString() } : null}
                  now={new Date().getTime()}
                />
              )}
            </div>
            {l.canInspect ? (
              <div className="border-t border-cream-300 px-5 py-4 text-sm">
                <p className="font-bold text-ink-900">Visiting times</p>
                {l.inspectionWindows.length ? <ul className="mt-1 text-ink-700">{l.inspectionWindows.map((w) => <li key={`${w.day}-${w.from}`} className="flex justify-between"><span>{WEEKDAYS[w.day]}</span><span className="tabular">{time(w.from)} to {time(w.to)}</span></li>)}</ul> : <p className="text-ink-700">By arrangement. Suggest a time that suits you.</p>}
              </div>
            ) : null}
          </div>

          <section aria-labelledby="checked">
            <h2 id="checked" className="text-lg font-bold text-ink-900">What&apos;s been checked</h2>
            <ul className="mt-2 divide-y divide-cream-300 border-y border-cream-300 text-sm">
              <CheckRow ok={l.approvalLevel === "confirmed"} yes="Landlord approved this listing" no={l.approvalLevel === "unconfirmed" ? "Approved, but we haven't confirmed who the landlord is" : "Landlord hasn't approved yet"} />
              <CheckRow ok={Boolean(l.checks.tenancy)} yes={`${first} is a tenant here`} no={`We haven't confirmed that ${first} rents here`} />
              <CheckRow ok={l.checks.landlordIdentity} yes="Landlord's ID checked" no="Landlord's ID not checked" />
              <CheckRow ok={Boolean(l.checks.ownership)} yes="Ownership documents reviewed" no="Ownership not checked" />
            </ul>
            <p className="mt-2 text-sm text-ink-600">Each check is separate. One doesn&apos;t prove another.</p>
          </section>

          {owner ? (
            <section aria-labelledby="owner">
              <h2 id="owner" className="text-lg font-bold text-ink-900">Listed by {owner.displayName}</h2>
              <p className="text-sm text-ink-600">Outgoing tenant, on {APP_NAME} since {new Date(owner.memberSince).getFullYear()}</p>
              <p className="mt-2 text-sm text-ink-700">{[owner.identityVerified ? "ID verified" : "ID not verified", owner.emailVerified ? "email confirmed" : "email not confirmed", owner.phoneVerified ? "phone confirmed" : "phone not confirmed"].join(", ")}.</p>
            </section>
          ) : null}

          <div className="space-y-4 border-t border-cream-300 pt-5 text-sm">
            <p className="text-ink-700"><strong className="text-ink-900">Never pay the outgoing tenant.</strong> They can&apos;t collect rent or a deposit for the landlord. <Link href="/safety" className="font-semibold text-emerald-700 underline underline-offset-4">Rent safely</Link></p>
            <ShareButton title={l.title} path={`/exit-connect/${l.id}`} />
            {viewer.party !== "owner" ? <ReportButton targetType="exit_listing" targetId={l.id} label="Report this listing" signedIn={Boolean(actor)} /> : null}
            {l.publishedAt ? <p className="text-ink-500">Listed {formatDate(l.publishedAt)}, updated {formatDate(l.updatedAt)}</p> : null}
          </div>
        </aside>
      </div>
      {!manage && l.canEnquire ? <MobileActionBar price={naira(l.rentKobo)} period={l.rentPeriod === "annual" ? "a year" : "a month"} label="Contact owner" href="#contact" /> : null}
    </main>
  );
}

function Bullets({ title, items }: { title: string; items: readonly string[] }) {
  return <div className="mt-5"><h3 className="font-bold text-ink-900">{title}</h3><ul className="mt-1.5 list-disc space-y-1 pl-5 text-ink-700 marker:text-ink-400">{items.map((x) => <li key={x}>{x}</li>)}</ul></div>;
}

function CheckRow({ ok, yes, no }: { ok: boolean; yes: string; no: string }) {
  return <li className="flex gap-2.5 py-2.5">{ok ? <Check className="mt-0.5 size-4 shrink-0 text-emerald-700" aria-hidden /> : <CircleDashed className="mt-0.5 size-4 shrink-0 text-ink-400" aria-hidden />}<span className={ok ? "font-semibold text-ink-900" : "text-ink-600"}>{ok ? yes : no}</span></li>;
}

/** Listed, today, and free: where this home is on the way to being empty. */
function Availability({ availableFrom, publishedAt, today, approved }: { availableFrom: Date; publishedAt: Date | null; today: Date; approved: boolean }) {
  const start = publishedAt && publishedAt < today ? publishedAt : today;
  const total = Math.max(1, diffDays(availableFrom, start));
  const left = diffDays(availableFrom, today);
  const pct = left <= 0 ? 100 : Math.min(96, Math.max(3, Math.round(((total - left) / total) * 100)));
  return (
    <section aria-labelledby="when" className="border-b border-cream-300 pb-8">
      <h2 id="when" className={h2}>{left <= 0 ? "Free now" : `Expected to be free ${formatDate(availableFrom, "long")}`}</h2>
      <p className="mt-1 text-ink-600">{left <= 0 ? "The move-out date has passed. Ask whether the home is empty before you visit." : `${left} day${left === 1 ? "" : "s"} from today. Moving dates can change${approved ? "" : ", and the landlord hasn't approved the listing yet"}.`}</p>
      <div className="mt-5" aria-hidden>
        <div className="relative h-2 rounded-full bg-cream-300">
          <div className="absolute inset-y-0 left-0 rounded-full bg-danfo-500" style={{ width: `${pct}%` }} />
          <span className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white bg-ink-900" style={{ left: `${pct}%` }} />
        </div>
        <div className="mt-2 flex justify-between text-sm text-ink-600"><span>{publishedAt ? `Listed ${formatDate(publishedAt)}` : "Today"}</span><span>Free {formatDate(availableFrom)}</span></div>
      </div>
    </section>
  );
}
