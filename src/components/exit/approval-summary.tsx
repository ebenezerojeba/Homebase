import { formatDate } from "@/lib/dates";
import { EXIT_CATEGORY_LABELS, exitCostBreakdown } from "@/lib/exit-connect";
import { CATEGORY_LABELS, type ListingCategory } from "@/lib/marketplace";
import { formatKobo } from "@/lib/money";
import type { ApprovalView } from "@/server/services/exit-approvals";

/** Exactly what the landlord is being asked to agree to. */
export function ApprovalSummary({ a }: { a: ApprovalView }) {
  const l = a.listing;
  const b = exitCostBreakdown(l.pricing);
  const rows: [string, string][] = [
    ["Tenant", `${a.tenantName}${a.tenantIdentityVerified ? " (ID verified)" : ""}`],
    ["Address", [l.address.line1, l.address.neighbourhood, l.address.lga].filter(Boolean).join(", ")],
    ["Listing", `${EXIT_CATEGORY_LABELS[l.type]}, ${(CATEGORY_LABELS[l.category as ListingCategory] ?? l.category).toLowerCase()}`],
    ["Moving out", formatDate(l.moveOutDate, "long")],
    ["Free from", formatDate(l.availableFrom, "long")],
    ...(l.maxOccupants ? [["Most people allowed", String(l.maxOccupants)] as [string, string]] : []),
  ];
  return (
    <div className="space-y-5">
      {l.images.length ? (
        <ul className="no-scrollbar flex gap-2 overflow-x-auto" tabIndex={0} aria-label="Photos of the home">
          {l.images.map((src, i) => <li key={src} className="h-32 w-44 shrink-0 overflow-hidden rounded-xl bg-cream-200">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt={`Photo ${i + 1} of ${l.title}`} className="size-full object-cover" /></li>)}
        </ul>
      ) : null}
      <dl className="divide-y divide-cream-300 border-y border-cream-300">
        {rows.map(([k, v]) => <div key={k} className="grid gap-x-4 py-2.5 sm:grid-cols-[11rem_1fr]"><dt className="text-ink-600">{k}</dt><dd className="font-semibold text-ink-900">{v}</dd></div>)}
        {b.lines.map((x) => <div key={x.label} className="grid gap-x-4 py-2.5 sm:grid-cols-[11rem_1fr]"><dt className="text-ink-600">{x.label}</dt><dd className="tabular font-semibold text-ink-900">{formatKobo(x.amountKobo)}</dd></div>)}
        <div className="grid gap-x-4 py-2.5 sm:grid-cols-[11rem_1fr]"><dt className="font-bold text-ink-900">Total to move in</dt><dd className="tabular font-bold text-ink-900">{formatKobo(b.totalKobo)}</dd></div>
      </dl>
      <div><p className="font-bold text-ink-900">{l.title}</p><p className="mt-1 max-w-prose whitespace-pre-line text-ink-700">{l.description}</p></div>
    </div>
  );
}
