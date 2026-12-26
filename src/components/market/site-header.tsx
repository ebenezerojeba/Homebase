"use client";

import { Menu, MessageSquare, X } from "lucide-react";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Logo } from "@/components/brand/logo";
import { buttonClass } from "@/components/ui/button";
import { APP_NAME } from "@/lib/brand";
import { cn } from "@/lib/cn";
import { reveal } from "@/lib/motion";

export interface HeaderUser {
  role: "landlord" | "tenant" | "admin";
  name: string;
}

/** Public marketplace header. Navigation adapts to who is signed in. */
export function SiteHeader({ user }: { user: HeaderUser | null }) {
  const pathname = usePathname();
  const [openOn, setOpenOn] = useState<string | null>(null);
  // Tied to the page it was opened on, so following a link always closes it.
  const open = openOn === pathname;
  const close = () => setOpenOn(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const dashboard = user ? (user.role === "landlord" ? "/landlord" : user.role === "tenant" ? "/tenant" : "/admin") : null;
  const list = { href: user?.role === "landlord" ? "/landlord/listings/new" : "/list", label: "List your property" };
  const links = [
    { href: "/homes", label: "Homes", hint: "Listed by landlords" },
    { href: "/exit-connect", label: "Upcoming vacancies", hint: "Homes before they're empty" },
    { href: "/student", label: "Student housing", hint: "Near Lagos campuses" },
    { href: "/roommates", label: "Roommates", hint: "Match on budget and habits" },
    { href: "/rooms", label: "Rooms", hint: "Share a flat" },
  ];
  const active = (href: string) => pathname === href || pathname.startsWith(href + "/");

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpenOn(null);
      toggle.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className="sticky top-0 z-40 border-b border-cream-300 bg-white">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-8 px-4 sm:px-6">
        <Link href="/" aria-label={`${APP_NAME} home`} className="shrink-0">
          <Logo size="md" />
        </Link>
        <nav className="hidden flex-1 items-center gap-6 lg:flex" aria-label="Marketplace">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={active(l.href) ? "page" : undefined}
              className={cn(
                "relative py-5 text-sm font-semibold transition-colors after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:origin-left after:bg-ink-900 after:transition-transform after:duration-200",
                active(l.href) ? "text-ink-900 after:scale-x-100" : "text-ink-600 after:scale-x-0 hover:text-ink-900 hover:after:scale-x-100",
              )}
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="hidden items-center gap-2 lg:flex">
          <Link href={list.href} className="px-2 py-2 text-sm font-semibold text-ink-700 underline decoration-ink-300 underline-offset-4 hover:text-ink-900 hover:decoration-ink-900">{list.label}</Link>
          {user ? (
            <>
              {user.role !== "admin" ? (
                <Link href={`/${user.role}/messages`} className="grid size-10 place-items-center rounded-xl text-ink-700 hover:bg-cream-100" aria-label="Messages">
                  <MessageSquare className="size-5" />
                </Link>
              ) : null}
              <Link href={dashboard!} className={buttonClass("primary", "md")}>Dashboard</Link>
            </>
          ) : (
            <>
              <Link href="/login" className="rounded-xl px-3 py-2 text-sm font-semibold text-ink-800 hover:bg-cream-100">Sign in</Link>
              <Link href="/register" className={buttonClass("primary", "md")}>Create account</Link>
            </>
          )}
        </div>
        <button ref={toggle} className="ml-auto grid size-11 place-items-center rounded-xl text-ink-800 lg:hidden" onClick={() => (open ? close() : setOpenOn(pathname))} aria-expanded={open} aria-controls="mobile-market-nav" aria-label={open ? "Close menu" : "Open menu"}>
          {open ? <X className="size-6" /> : <Menu className="size-6" />}
        </button>
      </div>
      <AnimatePresence>
        {open ? (
          <m.nav key="menu" id="mobile-market-nav" {...reveal} className="absolute inset-x-0 top-full max-h-[calc(100dvh-4rem)] overflow-y-auto border-b border-cream-300 bg-white px-4 pb-6 pt-2 shadow-pop lg:hidden" aria-label="Marketplace">
            <ul className="divide-y divide-cream-200">
              {[...links, { ...list, hint: "Free for landlords" }].map((l) => (
                <li key={l.href}>
                  <Link href={l.href} onClick={close} aria-current={active(l.href) ? "page" : undefined} className="flex items-baseline justify-between gap-4 py-3.5">
                    <span className="display text-xl font-bold text-ink-900">{l.label}</span>
                    <span className="text-right text-sm text-ink-500">{l.hint}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex gap-2">
              {user ? (
                <>
                  {user.role !== "admin" ? <Link href={`/${user.role}/messages`} onClick={close} className={buttonClass("outline", "lg", "flex-1")}>Messages</Link> : null}
                  <Link href={dashboard!} onClick={close} className={buttonClass("primary", "lg", "flex-1")}>Dashboard</Link>
                </>
              ) : (
                <>
                  <Link href="/login" onClick={close} className={buttonClass("outline", "lg", "flex-1")}>Sign in</Link>
                  <Link href="/register" onClick={close} className={buttonClass("primary", "lg", "flex-1")}>Create account</Link>
                </>
              )}
            </div>
          </m.nav>
        ) : null}
      </AnimatePresence>
    </header>
  );
}
