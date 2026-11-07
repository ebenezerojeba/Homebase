"use client";

import { Bell, BellOff, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api-client";
import { useToast } from "@/components/ui/toast";

export function SavedSearchList({ items }: { items: { id: string; name: string; alerts: boolean; href: string }[] }) {
  const router = useRouter();
  const toast = useToast();
  async function run(fn: () => Promise<unknown>) {
    try {
      await fn();
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't update");
    }
  }
  return (
    <ul className="divide-y divide-cream-200 rounded-2xl border border-cream-300 bg-white">
      {items.map((s) => (
        <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-3">
          <Link href={s.href} className="min-w-0 truncate font-semibold text-ink-900 hover:text-emerald-700">{s.name}</Link>
          <div className="flex shrink-0 items-center gap-1">
            <button type="button" onClick={() => run(() => api(`/api/saved-searches/${s.id}`, { method: "PATCH", body: { alerts: !s.alerts } }))} aria-label={s.alerts ? "Turn off alerts" : "Turn on alerts"} className="grid size-9 place-items-center rounded-lg text-ink-600 hover:bg-cream-100">
              {s.alerts ? <Bell className="size-4 text-emerald-700" /> : <BellOff className="size-4" />}
            </button>
            <button type="button" onClick={() => run(() => api(`/api/saved-searches/${s.id}`, { method: "DELETE" }))} aria-label="Delete saved search" className="grid size-9 place-items-center rounded-lg text-ink-500 hover:bg-rose-50 hover:text-rose-700">
              <Trash2 className="size-4" />
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}
