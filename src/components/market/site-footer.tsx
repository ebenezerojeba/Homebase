import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { APP_NAME, SUPPORT_EMAIL } from "@/lib/brand";

const GROUPS: { title: string; links: [string, string][] }[] = [
  { title: "Find a place", links: [["/homes", "Homes to rent"], ["/exit-connect", "Upcoming vacancies"], ["/student", "Student housing"], ["/roommates", "Roommates"], ["/rooms", "Rooms to share"]] },
  { title: "List a place", links: [["/list", "List your property"], ["/tenant/exit-connect/new", "I'm moving out"], ["/tenant/rooms", "I have a spare room"]] },
  { title: "Work out the cost", links: [["/tools/true-cost-calculator", "True cost calculator"], ["/tools/rent-calculator", "Move-in cost calculator"], ["/compare", "Compare homes"]] },
  { title: "Stay safe", links: [["/safety", "Renting safely"], ["/privacy", "Privacy"], ["/terms", "Terms"]] },
];

export function SiteFooter() {
  return (
    <footer className="bg-lagoon-900 text-lagoon-200">
      <div className="mx-auto max-w-7xl px-4 pb-10 pt-14 sm:px-6">
        <div className="grid gap-12 lg:grid-cols-[1.1fr_2fr]">
          <div className="max-w-sm space-y-4">
            <Logo tone="onDark" size="lg" />
            <p className="text-sm leading-relaxed">{APP_NAME} connects renters with landlords in Lagos. We never hold your rent or deposit, and we don&apos;t charge renters a fee.</p>
          </div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-4">
            {GROUPS.map((g) => (
              <nav key={g.title} aria-label={g.title}>
                <p className="text-sm font-bold text-white">{g.title}</p>
                <ul className="mt-3 space-y-1 text-sm">
                  {g.links.map(([href, label]) => (
                    <li key={href}><Link className="inline-block py-1 underline-offset-4 hover:text-white hover:underline" href={href}>{label}</Link></li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
        </div>
        <div className="mt-12 flex flex-col gap-2 border-t border-white/15 pt-6 text-sm sm:flex-row sm:justify-between">
          <p>If anyone asks you to pay before you&apos;ve seen a home, don&apos;t. Report the listing instead.</p>
          <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-white underline underline-offset-4">Contact us</a>
        </div>
      </div>
    </footer>
  );
}
