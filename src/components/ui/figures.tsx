import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface Figure { label: string; value: ReactNode; href?: string; alert?: boolean }

/** Related counts in one ruled strip. Use Stat when a single figure needs its own explanation. */
export function FigureStrip({ items, className }: { items: Figure[]; className?: string }) {
  return (
    <ul className={cn("grid grid-cols-2 overflow-hidden rounded-2xl border border-cream-300 bg-white sm:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]", className)}>
      {items.map((f) => {
        const body = (
          <>
            <span className={cn("tabular display block text-3xl font-bold leading-none", f.alert ? "text-amber-700" : "text-ink-900")}>{f.value}</span>
            <span className={cn("mt-1.5 block text-sm text-ink-600", f.href && "underline decoration-ink-300 underline-offset-4 group-hover:text-ink-900 group-hover:decoration-ink-900")}>{f.label}</span>
          </>
        );
        return <li key={f.label} className="-mb-px -mr-px border-b border-r border-cream-300">{f.href ? <Link href={f.href} className="group block h-full p-4 focus-visible:outline-offset-[-3px]">{body}</Link> : <div className="p-4">{body}</div>}</li>;
      })}
    </ul>
  );
}
