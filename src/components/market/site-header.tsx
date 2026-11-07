"use client";

import { Menu, MessageSquare, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Logo } from "@/components/brand/logo";
import { buttonClass } from "@/components/ui/button";
import { APP_NAME } from "@/lib/brand";
import { cn } from "@/lib/cn";

export interface HeaderUser {
  role: "landlord" | "tenant" | "admin";
  name: string;
}

/** Public marketplace header. Navigation adapts to who is signed in. */
export function SiteHeader({ user }: { user: HeaderUser | null }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const dashboard = user ? (user.role === "landlord" ? "/landlord" : user.role === "tenant" ? "/tenant" : "/admin") : null;
  const links = [
    { href: "/homes", label: "Find a Home" },
    { href: "/student", label: "Student Housing" },
    { href: "/roommates", label: "Find a Roommate" },
    { href: "/rooms", label: "Share a Room" },
    { href: user?.role === "landlord" ? "/landlord/listings/new" : "/list", label: "List Your Property" },
  ];
  const active = (href: string) => pathname === href || pathname.startsWith(href + "/");
  return (
    <header className="sticky top-0 z-40 border-b border-cream-300 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" aria-label={`${APP_NAME} home`} className="shrink-0">
          <Logo size="md" />
        </Link>
        <nav className="hidden items-center gap-1 lg:flex" aria-label="Marketplace">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={active(l.href) ? "page" : undefined}
              className={cn("rounded-lg px-3 py-2 text-sm font-semibold transition-colors", active(l.href) ? "text-emerald-700" : "text-ink-700 hover:bg-cream-100 hover:text-ink-900")}
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="hidden items-center gap-2 lg:flex">
          {user ? (
            <>
              {user.role !== "admin" ? (
                <Link href={`/${user.role}/messages`} className="grid size-10 place-items-center rounded-xl text-ink-700 hover:bg-cream-100" aria-label="Messages">
                  <MessageSquare className="size-5" />
                </Link>
              ) : null}
              <Link href={dashboard!} className={buttonClass("primary", "sm")}>Dashboard</Link>
            </>
          ) : (
            <>
              <Link href="/login" className="rounded-xl px-3 py-2 text-sm font-semibold text-ink-800 hover:bg-cream-100">Sign in</Link>
              <Link href="/register" className={buttonClass("primary", "sm")}>Get started</Link>
            </>
          )}
        </div>
        <button className="grid size-10 place-items-center rounded-xl text-ink-800 lg:hidden" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="mobile-market-nav" aria-label={open ? "Close menu" : "Open menu"}>
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>
      {open ? (
        <nav id="mobile-market-nav" className="animate-fade-in border-t border-cream-200 bg-white px-4 pb-4 pt-2 lg:hidden" aria-label="Marketplace">
          {links.map((l) => (
            <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="block rounded-xl px-3 py-3 text-sm font-semibold text-ink-800 hover:bg-cream-100">
              {l.label}
            </Link>
          ))}
          <div className="mt-2 flex gap-2 border-t border-cream-200 pt-3">
            {user ? (
              <>
                {user.role !== "admin" ? <Link href={`/${user.role}/messages`} onClick={() => setOpen(false)} className={buttonClass("outline", "md", "flex-1")}>Messages</Link> : null}
                <Link href={dashboard!} onClick={() => setOpen(false)} className={buttonClass("primary", "md", "flex-1")}>Dashboard</Link>
              </>
            ) : (
              <>
                <Link href="/login" onClick={() => setOpen(false)} className={buttonClass("outline", "md", "flex-1")}>Sign in</Link>
                <Link href="/register" onClick={() => setOpen(false)} className={buttonClass("primary", "md", "flex-1")}>Get started</Link>
              </>
            )}
          </div>
        </nav>
      ) : null}
    </header>
  );
}
