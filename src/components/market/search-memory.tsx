"use client";

import { History } from "lucide-react";
import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";

const KEY = "homebase:recent-searches";
const EVENT = "homebase:recent-searches";
interface Entry { href: string; label: string }

const read = () => {
  try {
    return localStorage.getItem(KEY) ?? "[]";
  } catch {
    return "[]";
  }
};
const parse = (raw: string): Entry[] => {
  try {
    const v = JSON.parse(raw) as Entry[];
    return Array.isArray(v) ? v.filter((e) => typeof e?.href === "string" && /^\/(homes|exit-connect)\?/.test(e.href) && typeof e.label === "string") : [];
  } catch {
    return [];
  }
};
const subscribe = (cb: () => void) => {
  window.addEventListener("storage", cb);
  window.addEventListener(EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(EVENT, cb);
  };
};
function write(list: Entry[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
    window.dispatchEvent(new Event(EVENT));
  } catch {
    /* private browsing: searches just aren't remembered */
  }
}

/** The visitor's last few searches. Kept on their device only and never sent to Homebase. */
export function SearchMemory({ href, label }: { href: string; label: string | null }) {
  const raw = useSyncExternalStore(subscribe, read, () => "[]");
  useEffect(() => {
    if (label) write([{ href, label }, ...parse(read()).filter((e) => e.label !== label)].slice(0, 6));
  }, [href, label]);
  const past = parse(raw).filter((e) => e.label !== label).slice(0, 4);
  if (!past.length) return null;
  return (
    <div className="no-scrollbar flex items-center gap-x-4 overflow-x-auto whitespace-nowrap text-sm">
      <span className="inline-flex shrink-0 items-center gap-1.5 text-ink-500"><History className="size-4" aria-hidden /> Recent searches</span>
      {past.map((e) => <Link key={e.href} href={e.href} className="font-semibold text-ink-800 underline decoration-ink-300 underline-offset-4 hover:decoration-ink-900">{e.label}</Link>)}
      <button type="button" onClick={() => write([])} className="text-ink-500 hover:text-ink-900">Clear</button>
    </div>
  );
}
