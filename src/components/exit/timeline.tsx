import Link from "next/link";
import { DrawLine } from "@/components/home/draw-line";
import { todayInBusinessTz } from "@/lib/dates";
import { nairaFromKobo } from "@/lib/money";
import type { ExitCard } from "@/server/services/exit-listings";

const MONTHS_SHOWN = 6;

/** Real homes placed under the month they are expected to be free. Reads left to right, or top to bottom on a phone. */
export function AvailabilityTimeline({ items }: { items: ExitCard[] }) {
  const today = todayInBusinessTz();
  const months = Array.from({ length: MONTHS_SHOWN }, (_, i) => new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + i, 1)));
  const key = (d: Date) => d.getUTCFullYear() * 12 + d.getUTCMonth();
  const byMonth = new Map(months.map((m) => [key(m), [] as ExitCard[]]));
  for (const i of items) byMonth.get(key(new Date(i.availableFrom)))?.push(i);
  return (
    <div className="relative">
      <DrawLine className="absolute inset-x-0 top-[7px] hidden lg:block" />
      <ol className="grid gap-y-8 lg:grid-cols-6 lg:gap-x-5">
        {months.map((m) => {
          const homes = byMonth.get(key(m))!;
          return (
            <li key={key(m)} className={homes.length ? "relative border-l-2 border-danfo-500 pl-5 lg:border-0 lg:pl-0" : "relative hidden lg:block"}>
              <span aria-hidden className={`absolute -left-[9px] top-1 size-4 rounded-full border-2 border-danfo-500 lg:static lg:block ${homes.length ? "bg-danfo-500" : "bg-lagoon-900"}`} />
              <p className="display text-lg font-bold text-white lg:mt-3">{m.toLocaleDateString("en-NG", { month: "long", timeZone: "UTC" })}</p>
              {homes.length ? (
                <ul className="mt-3 space-y-4">
                  {homes.slice(0, 3).map((h) => (
                    <li key={h.id}>
                      <Link href={h.href} className="group block focus-visible:outline-danfo-500">
                        <span className="block aspect-[5/4] overflow-hidden rounded-xl bg-lagoon-800">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {h.imageUrl ? <img src={h.imageUrl} alt="" loading="lazy" className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" /> : null}
                        </span>
                        <span className="mt-2 block text-sm font-bold text-white underline-offset-4 group-hover:underline">{h.neighbourhood}</span>
                        <span className="tabular block text-sm text-lagoon-200">{nairaFromKobo(h.annualRentKobo)} a year</span>
                        <span className="block text-sm text-danfo-500">from {new Date(h.availableFrom).toLocaleDateString("en-NG", { day: "numeric", month: "short", timeZone: "UTC" })}</span>
                      </Link>
                    </li>
                  ))}
                  {homes.length > 3 ? <li className="text-sm text-lagoon-200">and {homes.length - 3} more</li> : null}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-lagoon-300">None listed yet</p>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
