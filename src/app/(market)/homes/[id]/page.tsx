import { BadgeCheck, Bath, Check, BedDouble, CalendarDays, CircleDashed, Clock, GraduationCap, HandCoins, Home, Lock, MapPin, ShieldCheck, Sofa, Star, UserRound, View } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { cache } from "react";
import { CommunityNoteForm } from "@/components/market/community-note-form";
import { ListingActions } from "@/components/market/listing-actions";
import { MobileActionBar } from "@/components/market/mobile-action-bar";
import { ListingGrid } from "@/components/market/listing-card";
import { PhotoGallery } from "@/components/market/photo-gallery";
import { ShareButton } from "@/components/market/share-button";
import { NearbyPlaces } from "@/components/market/nearby-places";
import { ReportButton } from "@/components/market/report-button";
import { SaveButton } from "@/components/market/save-button";
import { TrueCostCard } from "@/components/market/true-cost-card";
import { APP_NAME } from "@/lib/brand";
import { AppError } from "@/lib/errors";
import { BADGE_LEVELS, CATEGORY_LABELS, CHECK_LABELS, FACILITY_GROUPS, FACILITY_LABELS, VERIFICATION_LABELS, confirmationAge, formatDistance, haversineM, type ListingCategory, type ListingCheck, type VerificationLevel } from "@/lib/marketplace";
import { formatKobo } from "@/lib/money";
import { label } from "@/lib/nigeria";
import { getActor } from "@/server/auth/current";
import { communityNotes } from "@/server/services/discovery";
import { getPublicListing, recordListingView, similarListings } from "@/server/services/listings";
import { filterOptions } from "@/server/services/market-ui";

const load = cache(async (id: string) => {
  const actor = await getActor();
  try {
    return { actor, data: await getPublicListing(id, actor) };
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
    title: `${l.title} — ${l.address.neighbourhood}, ${l.address.city} | ${APP_NAME}`,
    description: l.description.slice(0, 160),
    robots: l.status === "published" ? undefined : { index: false },
    openGraph: l.images[0] ? { images: [{ url: l.images[0].url }] } : undefined,
  };
}

const PERIOD = { annual: "per year", quarterly: "per quarter", monthly: "per month", nightly: "per night" } as const;
const CHECK_METHOD: Record<string, string> = { phone: "by phone", whatsapp: "on WhatsApp", in_person: "in person", email: "by email", documents: "document review", site_visit: "site visit" };
const PARTNER_KIND: Record<string, string> = { estate_owner: "Estate owner", developer: "Property developer", property_manager: "Property manager" };
const fmtDate = (d: Date | string) => new Date(d).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" });
const TOPIC_LABELS: Record<string, string> = { electricity: "Electricity", water: "Water", roads: "Roads", security: "Security", flooding: "Flooding", transport: "Transport", other: "Other" };

export default async function ListingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { actor, data } = await load(id);
  if (!data) notFound();
  const { listing: l, landlord, viewer } = data;
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  after(() => recordListingView(l.id, actor, ip).catch(() => undefined));
  const [opts, notes, similar] = await Promise.all([filterOptions(actor), communityNotes(l.address.city, l.address.neighbourhood), similarListings(l.id, actor)]);
  const v = VERIFICATION_LABELS[l.verification as VerificationLevel] ?? VERIFICATION_LABELS.unverified;
  const verified = BADGE_LEVELS.includes(l.verification);
  const confirmed = confirmationAge(l.lastConfirmedAt);
  const isCommercial = l.category === "commercial";
  const notStated = <span className="text-ink-400">Not stated</span>;
  const mapUrl = l.point
    ? `https://www.openstreetmap.org/export/embed.html?bbox=${l.point.lng - 0.01},${l.point.lat - 0.007},${l.point.lng + 0.01},${l.point.lat + 0.007}&layer=mapnik${l.pointApproximate ? "" : `&marker=${l.point.lat},${l.point.lng}`}`
    : null;

  return (
    <main id="main" className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <nav className="mb-4 text-sm text-ink-500" aria-label="Breadcrumb">
        <Link href="/homes" className="hover:text-ink-900">Homes</Link> <span aria-hidden>/</span>{" "}
        <Link href={`/homes?state=${encodeURIComponent(l.address.state)}`} className="hover:text-ink-900">{l.address.state}</Link> <span aria-hidden>/</span>{" "}
        {l.address.city === l.address.state && l.address.lga
          ? <Link href={`/homes?lga=${encodeURIComponent(l.address.lga)}`} className="hover:text-ink-900">{l.address.lga}</Link>
          : <Link href={`/homes?city=${encodeURIComponent(l.address.city)}`} className="hover:text-ink-900">{l.address.city}</Link>}
      </nav>

      {l.status !== "published" ? (
        <p className="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-700">
          {l.status === "let" ? "This home has been let." : l.status === "paused" ? "This listing is paused." : l.status === "expired" ? "The landlord hasn't confirmed this home is still available recently, so it's hidden from search. It may already be let." : `Status: ${label(l.status)} — only you and Homebase staff can see this page.`}
        </p>
      ) : null}

      <header className="mb-6 space-y-3">
        <div className="flex flex-wrap gap-2">
          {l.featured ? <span className="inline-flex items-center gap-1 rounded-lg bg-ink-900 px-2 py-1 text-xs font-bold text-white"><Star className="size-3.5" aria-hidden /> Featured</span> : null}
          {l.noAgencyFee ? <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2 py-1 text-xs font-bold text-ink-900"><HandCoins className="size-3.5" aria-hidden /> No agency fee</span> : null}
          <span className={verified ? "inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-xs font-bold text-emerald-800" : "rounded-lg bg-cream-200 px-2 py-1 text-xs font-bold text-ink-700"}>
            {verified ? <BadgeCheck className="size-3.5" aria-hidden /> : null} {v.label}
          </span>
          <span className="rounded-lg bg-cream-200 px-2 py-1 text-xs font-bold text-ink-700">{CATEGORY_LABELS[l.category as ListingCategory] ?? l.category}</span>
        </div>
        <h1 className="max-w-[24ch] text-4xl font-bold leading-[1.02] tracking-[-0.02em] text-ink-900 sm:text-5xl">{l.title}</h1>
        <p className="flex items-center gap-1.5 text-ink-600">
          <MapPin className="size-4" aria-hidden />
          {l.address.line1 ? `${l.address.line1}, ` : null}
          {[...new Set([l.address.neighbourhood, l.address.lga, l.address.city, l.address.state].filter(Boolean))].join(", ")}
        </p>
        {l.addressHidden ? <p className="flex items-center gap-1.5 text-xs text-ink-500"><Lock className="size-3.5" aria-hidden /> The street address is shared once your inspection is confirmed.</p> : null}
      </header>

      <PhotoGallery images={l.images} title={l.title} morphName={`home-${l.id}`} />

      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_380px] lg:gap-14">
        <div className="min-w-0 space-y-12">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-cream-300 pb-6 font-semibold text-ink-800">
              {!isCommercial ? <span className="inline-flex items-center gap-1.5"><BedDouble className="size-4" aria-hidden /> {l.bedrooms} bedroom{l.bedrooms === 1 ? "" : "s"}</span> : null}
              <span className="inline-flex items-center gap-1.5"><Bath className="size-4" aria-hidden /> {l.bathrooms} bathroom{l.bathrooms === 1 ? "" : "s"}{l.toilets != null ? ` · ${l.toilets} toilet${l.toilets === 1 ? "" : "s"}` : ""}</span>
              <span className="inline-flex items-center gap-1.5"><Sofa className="size-4" aria-hidden /> {label(l.furnishing)}</span>
              <span className="inline-flex items-center gap-1.5"><Home className="size-4" aria-hidden /> {l.accommodation === "shared" ? "Shared" : "Private"}</span>
              <span className="inline-flex items-center gap-1.5"><CalendarDays className="size-4" aria-hidden /> Available {new Date(l.availableFrom) <= new Date() ? "now" : `from ${new Date(l.availableFrom).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" })}`}</span>
            </div>

          <section aria-labelledby="desc">
            <h2 id="desc" className="text-2xl font-bold tracking-[-0.01em] text-ink-900">About this home</h2>
            <p className="mt-3 max-w-prose whitespace-pre-line leading-relaxed text-ink-700">{l.description}</p>
          </section>

          <section aria-labelledby="specs">
            <h2 id="specs" className="text-2xl font-bold tracking-[-0.01em] text-ink-900">Property details</h2>
            <dl className="mt-3 grid gap-x-10 border-t border-cream-300 sm:grid-cols-2">
              {([
                ["Type", CATEGORY_LABELS[l.category as ListingCategory] ?? l.category],
                ...(!isCommercial ? [["Bedrooms", String(l.bedrooms)]] : []),
                ["Bathrooms", String(l.bathrooms)],
                ["Toilets", l.toilets != null ? String(l.toilets) : notStated],
                ["Furnishing", label(l.furnishing)],
                ["Private or shared", l.accommodation === "shared" ? "Shared facilities" : "Private"],
                ["Location", `${l.address.neighbourhood}, ${l.address.lga} LGA`],
                ["Rent", `${formatKobo(l.pricing.rentKobo).replace(/\.00$/, "")} ${PERIOD[l.pricing.rentPeriod as keyof typeof PERIOD]}${l.pricing.negotiable ? " (negotiable)" : ""}`],
                ["Available", new Date(l.availableFrom) <= new Date() ? "Now" : `From ${fmtDate(l.availableFrom)}`],
                ["Price and availability", l.lastConfirmedAt ? `Confirmed ${fmtDate(l.lastConfirmedAt)}${l.lastConfirmedBy === "homebase" ? " by Homebase with the landlord" : " by the landlord"}` : notStated],
                ["Electricity", l.utilitiesInfo?.electricity ? label(l.utilitiesInfo.electricity) : notStated],
                ["Water", l.utilitiesInfo?.water ? label(l.utilitiesInfo.water) : notStated],
              ] as [string, React.ReactNode][]).map(([k, val]) => (
                <div key={k} className="flex justify-between gap-4 border-b border-cream-300 py-2.5">
                  <dt className="text-ink-600">{k}</dt>
                  <dd className="text-right font-semibold text-ink-900">{val}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section aria-labelledby="fac">
            <h2 id="fac" className="text-2xl font-bold tracking-[-0.01em] text-ink-900">Amenities</h2>
            {l.facilities.length ? (
              <div className="mt-3 space-y-3">
                {FACILITY_GROUPS.map((g) => {
                  const have = g.items.filter((f) => l.facilities.includes(f));
                  return have.length ? (
                    <div key={g.title}>
                      <p className="mb-1 text-sm font-semibold text-ink-500">{g.title}</p>
                      <ul className="grid grid-cols-2 gap-x-6 gap-y-1 text-ink-900 sm:grid-cols-3">
                        {have.map((f) => <li key={f} className="flex items-center gap-2 py-1"><Check className="size-4 shrink-0 text-emerald-700" aria-hidden />{FACILITY_LABELS[f]}</li>)}
                      </ul>
                    </div>
                  ) : null;
                })}
                <p className="text-xs text-ink-500">As stated by the {l.listingType === "authorised_representative" ? "representative" : "landlord"}{l.checks.find((c) => c.check === "inspection")?.at ? " and seen by Homebase during the inspection" : ". Check them when you inspect"}.</p>
              </div>
            ) : <p className="mt-2 text-sm text-ink-600">The landlord hasn&apos;t listed any amenities. Ask about power, water and security before you inspect.</p>}
          </section>

          <section aria-labelledby="costs" className="rounded-2xl bg-lagoon-100 p-5 sm:p-7">
            <h2 id="costs" className="text-2xl font-bold tracking-[-0.01em] text-ink-900">What you pay to move in</h2>
            <p className="text-sm text-ink-600">Every charge the landlord has declared. If anyone asks for a fee that isn&apos;t listed here, please report it.</p>
            <dl className="mt-4 divide-y divide-ink-900/15">
              {l.breakdown.lines.map((line) => (
                <div key={line.label} className="flex justify-between gap-4 py-2.5">
                  <dt className="text-ink-700">{line.label}</dt>
                  <dd className="tabular font-semibold text-ink-900">{formatKobo(line.amountKobo)}</dd>
                </div>
              ))}
              {l.noAgencyFee ? (
                <div className="flex justify-between gap-4 py-2.5">
                  <dt className="text-ink-700">Agency fee</dt>
                  <dd className="font-bold text-emerald-700">₦0</dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-4 pt-3">
                <dt className="font-bold text-ink-900">Total to move in</dt>
                <dd className="tabular display text-2xl font-bold text-ink-900">{formatKobo(l.breakdown.totalKobo)}</dd>
              </div>
            </dl>
            <UtilitiesInfo u={l.utilitiesInfo} />
            {l.utilitiesMonthlyKobo != null ? <p className="mt-2 text-sm text-ink-600">Estimated monthly running costs (utilities and charges): <strong className="tabular text-ink-900">{formatKobo(l.utilitiesMonthlyKobo)}</strong></p> : null}
            <p className="mt-3 text-xs text-ink-500">Homebase doesn&apos;t collect rent or deposits for listings. Pay the landlord only after inspecting and confirming ownership.</p>
          </section>

          {l.pricing.rentPeriod !== "nightly" ? (
            <TrueCostCard listingId={l.id} places={{ zones: opts.zones, workplaces: opts.workplaces }} signedIn={Boolean(actor)} defaultZoneId={opts.savedWorkplaceZoneId} hasIncome={opts.hasIncome} />
          ) : null}

          {l.videoEmbed || l.tourUrl || l.floorPlans.length ? (
            <section aria-labelledby="virtual" className="space-y-4">
              <h2 id="virtual" className="text-2xl font-bold tracking-[-0.01em] text-ink-900">Virtual viewing</h2>
              {l.videoEmbed ? (
                <div className="aspect-video overflow-hidden rounded-2xl bg-ink-900">
                  <iframe src={l.videoEmbed} title={`Video walkthrough of ${l.title}`} className="size-full" loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" referrerPolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-presentation" />
                </div>
              ) : null}
              {l.tourUrl ? (
                <a href={l.tourUrl} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-2 rounded-xl border border-cream-300 bg-white px-4 py-3 text-sm font-semibold text-ink-800 hover:bg-cream-50">
                  <View className="size-4" aria-hidden /> Open 360° tour (opens in a new tab)
                </a>
              ) : null}
              {l.floorPlans.length ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {l.floorPlans.map((p, i) => (
                    <a key={p.id} href={p.url} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-xl border border-cream-300 bg-white">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.url} alt={`Floor plan ${i + 1}`} loading="lazy" className="w-full object-contain" />
                    </a>
                  ))}
                </div>
              ) : null}
            </section>
          ) : null}

          <section aria-labelledby="area" className="space-y-4">
            <h2 id="area" className="text-2xl font-bold tracking-[-0.01em] text-ink-900">The area</h2>
            {mapUrl ? (
              <div className="overflow-hidden rounded-2xl border border-cream-300">
                <iframe src={mapUrl} title={`Map of ${l.address.neighbourhood}`} className="h-72 w-full" loading="lazy" referrerPolicy="no-referrer" />
                <p className="bg-white px-3 py-2 text-xs text-ink-500">{l.pointApproximate ? "Approximate area only. The exact location is shared after a confirmed inspection." : "Exact location."} Map © OpenStreetMap contributors.</p>
              </div>
            ) : null}
            {l.institutions.length && l.point ? (
              <ul className="space-y-1 text-sm text-ink-700">
                {l.institutions.map((i) => (
                  <li key={i.id} className="flex items-center gap-2"><GraduationCap className="size-4 text-ink-400" aria-hidden /> About {formatDistance(haversineM(l.point!, i))} from {i.name} (straight line, approximate)</li>
                ))}
              </ul>
            ) : null}
            {l.commuteZone ? <p className="text-sm text-ink-600">Commute area: <strong className="text-ink-900">{l.commuteZone.name}</strong></p> : null}
            <div className="rounded-2xl border border-cream-300 bg-white p-5">
              <h3 className="mb-3 font-bold text-ink-900">Nearby</h3>
              <NearbyPlaces listingId={l.id} />
            </div>
            <div className="rounded-2xl border border-cream-300 bg-white p-5">
              <h3 className="font-bold text-ink-900">What residents say about {l.address.neighbourhood}</h3>
              <p className="text-xs text-ink-500">Community notes are personal experiences shared by Homebase users. They aren&apos;t verified.</p>
              {notes.length ? (
                <ul className="mt-3 space-y-3">
                  {notes.map((n) => (
                    <li key={n._id.toString()} className="rounded-xl bg-cream-50 p-3 text-sm">
                      <p className="text-sm font-semibold text-ink-600">{TOPIC_LABELS[n.topic] ?? n.topic}, {new Date(n.createdAt).toLocaleDateString("en-NG", { month: "short", year: "numeric" })}</p>
                      <p className="mt-1 text-ink-800">{n.body}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-ink-600">No notes for this area yet.</p>
              )}
              {actor && actor.role !== "admin" ? <CommunityNoteForm city={l.address.city} neighbourhood={l.address.neighbourhood} /> : null}
            </div>
          </section>
        </div>

        <aside id="contact" className="scroll-mt-20 space-y-8 lg:sticky lg:top-24 lg:self-start">
          <div className="overflow-hidden rounded-2xl border-2 border-ink-900 bg-white">
          <div className="p-5">
            <p className="tabular display text-4xl font-bold tracking-[-0.02em] text-ink-900">{formatKobo(l.pricing.rentKobo).replace(/\.00$/, "")}</p>
            <p className="text-sm text-ink-600">{PERIOD[l.pricing.rentPeriod as keyof typeof PERIOD]}{l.pricing.negotiable ? ", negotiable" : ""}</p>
            <p className="mt-2 text-sm text-ink-700">Total to move in: <strong className="tabular">{formatKobo(l.breakdown.totalKobo).replace(/\.00$/, "")}</strong></p>
            <p className={confirmed.stale ? "mt-1 text-xs font-semibold text-amber-700" : "mt-1 text-xs text-ink-500"}>{confirmed.label}</p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              {actor ? <SaveButton listingId={l.id} initial={viewer.saved} /> : null}
              <Link href={`/compare?ids=${l.id}`} className="text-sm font-semibold text-ink-600 hover:text-ink-900">Compare</Link>
            </div>
            <div className="mt-3 border-t border-cream-200 pt-3"><ShareButton title={l.title} path={`/homes/${l.id}`} /></div>
          </div>
          <div className="border-t border-cream-300"><ListingActions listingId={l.id} title={l.title} viewerRole={actor?.role ?? null} isOwner={viewer.isOwner} status={l.status} /></div>
          </div>
          {landlord ? (
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <span className="grid size-11 place-items-center rounded-full bg-ink-900 text-white"><UserRound className="size-5" aria-hidden /></span>
                <div>
                  <p className="font-bold text-ink-900">{landlord.partner ? landlord.partner.company : landlord.displayName}</p>
                  <p className="text-xs text-ink-500">{landlord.partner ? `${PARTNER_KIND[landlord.partner.kind] ?? "Partner"}, ` : ""}{l.listingType === "authorised_representative" ? `Authorised representative${l.representative?.relationship ? ` (${label(l.representative.relationship)})` : ""}` : "Landlord"}, on {APP_NAME} since {new Date(landlord.memberSince).getFullYear()}</p>
                </div>
              </div>
              <ul className="space-y-1 text-sm text-ink-700">
                <li className="flex items-center gap-2"><ShieldCheck className={landlord.identityVerified ? "size-4 text-emerald-700" : "size-4 text-ink-300"} aria-hidden /> Identity {landlord.identityVerified ? "verified by Homebase" : "not yet verified"}</li>
                <li className="flex items-center gap-2"><ShieldCheck className={landlord.emailVerified ? "size-4 text-emerald-700" : "size-4 text-ink-300"} aria-hidden /> Email {landlord.emailVerified ? "confirmed" : "not confirmed"}</li>
                <li className="flex items-center gap-2"><ShieldCheck className={landlord.phoneVerified ? "size-4 text-emerald-700" : "size-4 text-ink-300"} aria-hidden /> Phone {landlord.phoneVerified ? "confirmed" : "not confirmed"}</li>
                <li className="flex items-center gap-2"><Home className="size-4 text-ink-400" aria-hidden /> {landlord.activeListings} active listing{landlord.activeListings === 1 ? "" : "s"}</li>
              </ul>
            </div>
          ) : null}
          <div className="border-t border-cream-300 pt-6 text-sm">
            <p className="flex items-center gap-2 font-bold text-ink-900">{verified ? <BadgeCheck className="size-4 text-emerald-700" aria-hidden /> : <Clock className="size-4 text-ink-400" aria-hidden />} {v.label}</p>
            <p className="mt-1 text-ink-600">{v.description}</p>
            <ul className="mt-3 space-y-2">
              {l.checks.map((c) => (
                <li key={c.check} className="flex gap-2">
                  {c.at ? <BadgeCheck className="mt-0.5 size-4 shrink-0 text-emerald-700" aria-hidden /> : <CircleDashed className="mt-0.5 size-4 shrink-0 text-ink-300" aria-hidden />}
                  <span>
                    <span className="font-semibold text-ink-900">{CHECK_LABELS[c.check as ListingCheck].title}</span>
                    <span className="block text-xs text-ink-600">{c.at ? `Checked ${fmtDate(c.at)}${c.method ? ` (${CHECK_METHOD[c.method] ?? c.method})` : ""}` : "Not checked yet"}</span>
                  </span>
                </li>
              ))}
            </ul>
            {l.publishedAt ? <p className="mt-2 text-xs text-ink-500">Listed {new Date(l.publishedAt).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" })}, updated {new Date(l.updatedAt).toLocaleDateString("en-NG", { day: "numeric", month: "short" })}</p> : null}
            <div className="mt-3 border-t border-cream-200 pt-3">
              <ReportButton targetType="listing" targetId={l.id} label="Report this listing" signedIn={Boolean(actor)} />
            </div>
          </div>
        </aside>
      </div>

      {similar.length ? (
        <section aria-labelledby="similar" className="mt-20 border-t border-cream-300 pt-12">
          <h2 id="similar" className="mb-8 text-3xl font-bold tracking-[-0.015em] text-ink-900">Similar homes available</h2>
          <ListingGrid items={similar} canSave={Boolean(actor)} />
        </section>
      ) : null}
      {l.status === "published" && !viewer.isOwner ? <MobileActionBar price={formatKobo(l.pricing.rentKobo).replace(/\.00$/, "")} period={PERIOD[l.pricing.rentPeriod as keyof typeof PERIOD]} label="Contact landlord" href="#contact" /> : null}
    </main>
  );
}

const UTIL_LABELS: Record<string, string> = {
  prepaid_meter: "Prepaid meter", postpaid_meter: "Postpaid meter", shared_meter: "Shared meter", estate_supply: "Estate supply", none: "None",
  borehole: "Borehole", public_mains: "Public mains", well: "Well", water_vendor: "Water vendor",
  tarred: "Tarred road", untarred: "Untarred road", seasonal: "Access can be difficult in rainy season",
};

function UtilitiesInfo({ u }: { u: { electricity?: string | null; electricityBand?: string | null; water?: string | null; roadAccess?: string | null; notes?: string | null } | null | undefined }) {
  if (!u) return null;
  const rows = [
    u.electricity ? ["Electricity", `${UTIL_LABELS[u.electricity] ?? u.electricity}${u.electricityBand ? ` (Band ${u.electricityBand}, as stated by the landlord)` : ""}`] : null,
    u.water ? ["Water", UTIL_LABELS[u.water] ?? u.water] : null,
    u.roadAccess ? ["Road", UTIL_LABELS[u.roadAccess] ?? u.roadAccess] : null,
    u.notes ? ["Notes", u.notes] : null,
  ].filter((r): r is [string, string] => Boolean(r));
  if (!rows.length) return null;
  return (
    <dl className="mt-3 grid gap-1 rounded-xl bg-cream-50 p-3 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-4">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="font-semibold text-ink-800">{k}</dt>
          <dd className="text-ink-700">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

