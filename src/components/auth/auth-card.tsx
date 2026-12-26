import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/brand/logo";
import { LagosBlock } from "@/components/home/lagos-block";
import { APP_NAME } from "@/lib/brand";

export function AuthCard({ title, subtitle, children, footer }: { title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-white lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <main id="main" className="flex flex-col px-5 py-6 sm:px-10">
        <Link href="/" className="self-start rounded-lg" aria-label={`${APP_NAME} home`}>
          <Logo size="lg" />
        </Link>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          <h1 className="text-4xl font-bold leading-none tracking-[-0.02em] text-ink-900">{title}</h1>
          {subtitle ? <p className="mt-3 text-ink-600">{subtitle}</p> : null}
          <div className="mt-7">{children}</div>
          {footer ? <div className="mt-7 border-t border-cream-300 pt-5 text-sm text-ink-600">{footer}</div> : null}
        </div>
      </main>
      <div className="relative hidden overflow-hidden bg-lagoon-100 lg:block" aria-hidden>
        <LagosBlock className="absolute bottom-0 left-1/2 h-[92%] max-h-[52rem] w-auto max-w-none -translate-x-1/2" preserveAspectRatio="xMidYMax meet" />
      </div>
    </div>
  );
}
