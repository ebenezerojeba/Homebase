import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { buttonClass } from "@/components/ui/button";
import { APP_NAME } from "@/lib/brand";
import { getActor } from "@/server/auth/current";

export const metadata: Metadata = {
  title: `List your property free — ${APP_NAME}`,
  description: "Landlords: list your property free, reach renters directly, schedule inspections and manage tenancies in one place.",
};

const STEPS = [
  { t: "Set the full price", b: "List rent, deposit, service charge and any other fees. Renters see the full move-in total." },
  { t: "Add photos and video", b: "Upload at least three photos and add a YouTube/Vimeo walkthrough or 360° tour link." },
  { t: "Get verified", b: "Submit ownership documents privately. Once reviewed, your listings show a verification badge." },
  { t: "Answer in the app", b: "Talk to renters without sharing your phone number." },
  { t: "Book inspections", b: "Publish time slots; renters book, you confirm. Reminders go out automatically." },
  { t: "Manage the tenancy", b: "Rent ledger, receipts, repairs and documents on one shared record." },
];

export default async function ListPage() {
  const actor = await getActor();
  if (actor?.role === "landlord") redirect("/landlord/listings/new");
  return (
    <main id="main">
      <section className="bg-lagoon-950 text-white">
        <div className="mx-auto grid max-w-7xl items-end gap-8 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-[1.2fr_1fr] lg:gap-16">
          <h1 className="text-5xl font-bold leading-[0.95] tracking-[-0.03em] text-white sm:text-7xl">List your property free</h1>
          <div>
            <p className="max-w-prose text-lg text-lagoon-100">Reach renters directly, without agents in the middle. Show every cost upfront and earn the “No agency fee” badge.</p>
            {actor ? (
              <p className="mt-6 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-700">You&apos;re signed in as a {actor.role === "tenant" ? "home-seeker" : actor.role}. To list a property, sign out and create a landlord account.{actor.role === "tenant" ? <> Moving out? <Link href="/tenant/exit-connect/new" className="font-semibold underline underline-offset-4">Announce the home you&apos;re leaving</Link>.</> : null}</p>
            ) : (
              <div className="mt-6 flex flex-wrap gap-3">
                <Link href="/register?role=landlord&next=/landlord/listings/new" className={buttonClass("accent", "lg")}>Create a landlord account</Link>
                <Link href="/login?next=/landlord/listings/new" className={buttonClass("outline", "lg", "border-white/30 bg-transparent text-white hover:bg-white/10")}>I already have one</Link>
              </div>
            )}
          </div>
        </div>
      </section>
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20">
        <h2 className="text-3xl font-bold tracking-[-0.02em] text-ink-900 sm:text-4xl">From empty to let</h2>
        <ol className="mt-8 border-t border-cream-300">
          {STEPS.map((f, i) => (
            <li key={f.t} className="grid grid-cols-[2.5rem_1fr] items-baseline gap-x-2 border-b border-cream-300 py-5 md:grid-cols-[4rem_20rem_1fr]">
              <span className="tabular display text-2xl font-bold text-emerald-700" aria-hidden>{i + 1}</span>
              <h3 className="text-xl font-bold text-ink-900">{f.t}</h3>
              <p className="col-start-2 mt-1 max-w-prose text-ink-600 md:col-start-3 md:mt-0">{f.b}</p>
            </li>
          ))}
        </ol>
        <p className="mt-8 max-w-prose text-sm text-ink-600">Listing on behalf of an owner? You can list as an authorised representative. You&apos;ll need to upload a letter of authority, and you can&apos;t charge the renter an agency fee on a “No agency fee” listing.</p>
      </div>
    </main>
  );
}
