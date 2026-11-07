import { CalendarCheck, Camera, HandCoins, MessageSquare, ScrollText, ShieldCheck } from "lucide-react";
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

export default async function ListPage() {
  const actor = await getActor();
  if (actor?.role === "landlord") redirect("/landlord/listings/new");
  return (
    <main id="main" className="mx-auto max-w-5xl space-y-10 px-4 py-12 sm:px-6">
      <section className="space-y-4 text-center">
        <h1 className="text-4xl font-extrabold tracking-tight text-ink-900 sm:text-5xl">List your property free.</h1>
        <p className="mx-auto max-w-2xl text-lg text-ink-600">Reach renters directly, without agents in the middle. Show every cost upfront and earn the “No agency fee” badge.</p>
        <div className="flex flex-wrap justify-center gap-3">
          {actor ? (
            <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-700">You&apos;re signed in as a {actor.role === "tenant" ? "home-seeker" : actor.role}. To list a property, sign out and create a landlord account.</p>
          ) : (
            <>
              <Link href="/register?role=landlord&next=/landlord/listings/new" className={buttonClass("accent", "lg")}>Create a landlord account</Link>
              <Link href="/login?next=/landlord/listings/new" className={buttonClass("outline", "lg")}>I already have one</Link>
            </>
          )}
        </div>
      </section>
      <section className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {[
          { icon: Camera, t: "Photos, video and floor plans", b: "Upload at least three photos and add a YouTube/Vimeo walkthrough or 360° tour link." },
          { icon: HandCoins, t: "Transparent pricing", b: "List rent, deposit, service charge and any other fees. Renters see the full move-in total." },
          { icon: ShieldCheck, t: "Get verified", b: "Submit ownership documents privately. Once reviewed, your listings show a verification badge." },
          { icon: CalendarCheck, t: "Inspection scheduling", b: "Publish time slots; renters book, you confirm. Reminders go out automatically." },
          { icon: MessageSquare, t: "In-app messaging", b: "Talk to renters without sharing your phone number." },
          { icon: ScrollText, t: "Then manage the tenancy", b: "Rent ledger, receipts, repairs and documents on one shared record." },
        ].map((f) => (
          <div key={f.t} className="rounded-2xl border border-cream-300 bg-white p-5">
            <f.icon className="size-5 text-emerald-700" aria-hidden />
            <h2 className="mt-2 font-bold text-ink-900">{f.t}</h2>
            <p className="mt-1 text-sm text-ink-600">{f.b}</p>
          </div>
        ))}
      </section>
      <p className="text-center text-xs text-ink-500">Listing on behalf of an owner? You can list as an authorised representative — you&apos;ll need to upload a letter of authority, and you can&apos;t charge the renter an agency fee on a “No agency fee” listing.</p>
    </main>
  );
}
