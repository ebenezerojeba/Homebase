"use client";

import { MapPin } from "lucide-react";
import { useEffect, useState } from "react";
import { formatDistance } from "@/lib/marketplace";

interface Place {
  name: string;
  category: string;
  distanceM: number;
}

/** Nearby places from OpenStreetMap, fetched after the page loads so it never slows the listing down. */
export function NearbyPlaces({ listingId }: { listingId: string }) {
  const [state, setState] = useState<{ loading: boolean; available: boolean; places: Place[] }>({ loading: true, available: false, places: [] });
  useEffect(() => {
    const ctl = new AbortController();
    fetch(`/api/listings/${listingId}/nearby`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : { available: false, places: [] }))
      .then((d: { available: boolean; places: Place[] }) => setState({ loading: false, available: d.available, places: d.places ?? [] }))
      .catch(() => setState({ loading: false, available: false, places: [] }));
    return () => ctl.abort();
  }, [listingId]);

  if (state.loading) return <p className="text-sm text-ink-500">Looking up nearby places…</p>;
  if (!state.available || !state.places.length) return <p className="text-sm text-ink-600">Nearby places aren&apos;t available for this home yet.</p>;
  const groups = new Map<string, Place[]>();
  for (const p of state.places) groups.set(p.category, [...(groups.get(p.category) ?? []), p]);
  return (
    <div className="space-y-3">
      <div className="grid gap-4 sm:grid-cols-2">
        {[...groups.entries()].map(([cat, items]) => (
          <div key={cat}>
            <p className="text-xs font-bold uppercase tracking-wide text-ink-500">{cat}</p>
            <ul className="mt-1 space-y-1 text-sm">
              {items.map((p) => (
                <li key={`${p.name}-${p.distanceM}`} className="flex items-center justify-between gap-2">
                  <span className="inline-flex min-w-0 items-center gap-1.5 text-ink-800"><MapPin className="size-3.5 shrink-0 text-ink-400" aria-hidden /><span className="truncate">{p.name}</span></span>
                  <span className="tabular shrink-0 text-ink-500">{formatDistance(p.distanceM)}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="text-[11px] text-ink-400">Source: © OpenStreetMap contributors. Straight-line distances from the approximate location.</p>
    </div>
  );
}
