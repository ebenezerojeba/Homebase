import Link from "next/link";

export const metadata = { title: "Demo — fictional listings", robots: { index: false, follow: false } };

/** Every demo page sits under this banner so fictional records can't be mistaken for live ones. */
export default function DemoLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="sticky top-0 z-40 border-b-2 border-amber-500 bg-amber-300 text-ink-900" role="note">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm sm:px-6">
          <p className="font-bold">DEMO MODE · Every listing, price and landlord on these pages is fictional. Nothing here is available to rent.</p>
          <div className="inline-flex rounded-lg bg-white/70 p-0.5 text-xs font-bold" role="group" aria-label="Data source">
            <span className="rounded-md bg-ink-900 px-2.5 py-1 text-white" aria-current="page">Demo</span>
            <Link href="/" className="rounded-md px-2.5 py-1 hover:bg-white">Live data</Link>
          </div>
        </div>
      </div>
      {children}
    </>
  );
}
