import { X } from "lucide-react";
import Link from "next/link";

/** Each filter in use, removable on its own. */
export function ActiveFilters({ items, clearHref }: { items: { label: string; removeHref: string }[]; clearHref: string }) {
  if (!items.length) return null;
  return (
    <ul className="flex flex-wrap items-center gap-2 text-sm" aria-label="Filters in use">
      {items.map((i) => (
        <li key={i.label}>
          <Link href={i.removeHref} scroll={false} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-lagoon-100 pl-3 pr-2 font-semibold text-ink-900 hover:bg-lagoon-200">
            {i.label} <X className="size-4" aria-hidden /><span className="sr-only">, remove filter</span>
          </Link>
        </li>
      ))}
      <li><Link href={clearHref} scroll={false} className="px-1 font-semibold text-emerald-700 underline-offset-4 hover:underline">Clear all</Link></li>
    </ul>
  );
}
