import type { Metadata } from "next";
import { APP_NAME, SUPPORT_EMAIL } from "@/lib/brand";

export const metadata: Metadata = { title: `Renting safely — ${APP_NAME}` };

const TIPS = [
  ["Inspect before you pay anything", "Never pay rent, a deposit or an “inspection fee” for a place you haven't seen in person. Book an inspection through Homebase."],
  ["Confirm who you're dealing with", "Ask to see proof of ownership or a letter of authority. Listings marked “Documents reviewed” or “Property verified” have been checked by our team — but still inspect."],
  ["Never pay the person moving out", "On an upcoming vacancy, the outgoing tenant can't collect rent or a deposit for the landlord. Wait for the landlord's approval and meet the landlord before you agree to anything."],
  ["Keep conversations in the app", "Homebase chat keeps a record and hides your phone number. Be wary of anyone who pushes you to move to WhatsApp straight away."],
  ["Watch for pressure", "“Pay today or lose it”, prices far below the area, or refusing an inspection are common signs of a scam."],
  ["Get a written agreement and receipt", "Before paying, get the tenancy terms in writing and a receipt for every payment. Pay into an account in the landlord's name."],
  ["Report anything suspicious", "Use “Report” on any listing, profile or message. Reports are confidential, and listings reported by several people are hidden while we review them."],
] as const;

export default function SafetyPage() {
  return (
    <main id="main" className="mx-auto max-w-3xl space-y-8 px-4 py-12 sm:px-6">
      <div>
        <h1 className="text-5xl font-bold leading-none tracking-[-0.03em] text-ink-900 sm:text-6xl">Renting safely</h1>
        <p className="mt-4 text-lg text-ink-700">{APP_NAME} never holds rent or deposits for listings, and we never ask you to pay to view a property.</p>
      </div>
      <ol className="border-t border-cream-300">
        {TIPS.map(([t, b]) => (
          <li key={t} className="border-b border-cream-300 py-5">
            <h2 className="text-xl font-bold text-ink-900">{t}</h2>
            <p className="mt-1 max-w-prose text-ink-700">{b}</p>
          </li>
        ))}
      </ol>
      <section className="rounded-2xl bg-lagoon-100 p-6 text-ink-700">
        <h2 className="text-2xl font-bold text-ink-900">What our badges mean</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li><strong>Unverified</strong> — we haven&apos;t reviewed documents for this listing yet.</li>
          <li><strong>Documents reviewed</strong> — we checked documents showing the right to let the property. We didn&apos;t visit it.</li>
          <li><strong>Property verified</strong> — documents reviewed and the address checked.</li>
        </ul>
        <p className="mt-3">Fair housing: landlords and roommates may not refuse anyone because of ethnicity, religion, tribe, disability or similar characteristics. Report discrimination using the report button or email {SUPPORT_EMAIL}.</p>
      </section>
    </main>
  );
}
