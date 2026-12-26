import { buttonClass } from "@/components/ui/button";

/** Keeps the price and the contact action in reach on phones. Desktop has the sticky panel instead. */
export function MobileActionBar({ price, period, label, href }: { price: string; period: string; label: string; href: string }) {
  return (
    <>
      <div className="h-20 lg:hidden" aria-hidden />
      <div className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-cream-300 bg-white lg:hidden">
        <div className="flex items-center justify-between gap-4 px-4 py-3">
          <p className="tabular min-w-0 leading-tight"><span className="display block truncate text-xl font-bold text-ink-900">{price}</span><span className="text-sm text-ink-600">{period}</span></p>
          <a href={href} className={buttonClass("primary", "lg", "shrink-0")}>{label}</a>
        </div>
      </div>
    </>
  );
}
