import type { Metadata } from "next";
import { APP_NAME, SUPPORT_EMAIL } from "@/lib/brand";

export const metadata: Metadata = { title: `Renting safely — ${APP_NAME}` };

const TIPS = [
  ["Inspect before you pay anything", "Never pay rent, a deposit or an “inspection fee” for a place you haven't seen in person. Book an inspection through Homebase."],
  ["Confirm who you're dealing with", "Ask to see proof of ownership or a letter of authority. Listings marked “Documents reviewed” or “Property verified” have been checked by our team — but still inspect."],
  ["Keep conversations in the app", "Homebase chat keeps a record and hides your phone number. Be wary of anyone who pushes you to move to WhatsApp straight away."],
  ["Watch for pressure", "“Pay today or lose it”, prices far below the area, or refusing an inspection are common signs of a scam."],
  ["Get a written agreement and receipt", "Before paying, get the tenancy terms in writing and a receipt for every payment. Pay into an account in the landlord's name."],
  ["Report anything suspicious", "Use “Report” on any listing, profile or message. Reports are confidential, and listings reported by several people are hidden while we review them."],
] as const;

export default function SafetyPage() {
  return (
    <main id="main" className="mx-auto max-w-3xl space-y-8 px-4 py-12 sm:px-6">
      <div>
        <h1 className="text-4xl font-extrabold tracking-tight text-ink-900">Renting safely</h1>
        <p className="mt-2 text-ink-600">{APP_NAME} never holds rent or deposits for listings, and we never ask you to pay to view a property.</p>
      </div>
      <ol className="space-y-4">
        {TIPS.map(([t, b], i) => (
          <li key={t} className="flex gap-4 rounded-2xl border border-cream-300 bg-white p-5">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-ink-900 text-sm font-bold text-white">{i + 1}</span>
            <div>
              <h2 className="font-bold text-ink-900">{t}</h2>
              <p className="mt-1 text-sm text-ink-600">{b}</p>
            </div>
          </li>
        ))}
      </ol>
      <section className="rounded-2xl bg-cream-200 p-5 text-sm text-ink-700">
        <h2 className="font-bold text-ink-900">What our badges mean</h2>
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
