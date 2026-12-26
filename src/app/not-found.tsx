import Link from "next/link";
import { buttonClass } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main id="main" className="grid min-h-[60dvh] place-items-center px-4 text-center">
      <div>
        <h1 className="text-4xl font-bold leading-[1.02] tracking-[-0.02em] text-ink-900 sm:text-5xl">Nobody lives at this address</h1>
        <p className="mx-auto mt-4 max-w-md text-lg text-ink-700">The page doesn&apos;t exist, the home has been taken down, or you don&apos;t have access to it.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href="/homes" className={buttonClass("primary", "lg")}>Find a home</Link>
          <Link href="/" className={buttonClass("outline", "lg")}>Go to the homepage</Link>
        </div>
      </div>
    </main>
  );
}
