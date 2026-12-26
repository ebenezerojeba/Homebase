"use client";

import { Button } from "@/components/ui/button";

/** Generic error boundary. Never shows stack traces; the digest lets support find the server log entry. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main id="main" className="grid min-h-[60dvh] place-items-center px-4 text-center">
      <div>
        <h1 className="text-4xl font-bold leading-[1.02] tracking-[-0.02em] text-ink-900">Something went wrong</h1>
        <p className="mx-auto mt-4 max-w-md text-lg text-ink-700">Please try again. If it keeps happening, contact support{error.digest ? ` and quote reference ${error.digest}` : ""}.</p>
        <Button className="mt-6" onClick={reset}>Try again</Button>
      </div>
    </main>
  );
}
