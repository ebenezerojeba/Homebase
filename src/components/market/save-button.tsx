"use client";

import { Heart } from "lucide-react";
import * as m from "motion/react-m";
import { useState } from "react";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { useToast } from "@/components/ui/toast";

export function SaveButton({ listingId, initial, compact }: { listingId: string; initial: boolean; compact?: boolean }) {
  const [saved, setSaved] = useState(initial);
  const [pending, setPending] = useState(false);
  const toast = useToast();
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={saved ? "Remove from saved homes" : "Save this home"}
      disabled={pending}
      onClick={async (e) => {
        e.preventDefault();
        setPending(true);
        const next = !saved;
        setSaved(next);
        try {
          await api(`/api/listings/${listingId}/save`, { body: { save: next } });
          toast.success(next ? "Saved to your homes" : "Removed from saved homes");
        } catch (err) {
          setSaved(!next);
          toast.error(err instanceof Error ? err.message : "Couldn't save");
        } finally {
          setPending(false);
        }
      }}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-full font-semibold transition-colors",
        compact ? "size-9 bg-white/95 text-ink-800 shadow-sm hover:bg-white" : "h-10 border border-cream-300 bg-white px-4 text-sm text-ink-800 hover:bg-cream-50",
      )}
    >
      <m.span className="inline-flex" animate={{ scale: saved ? [1, 1.35, 1] : 1 }} transition={{ duration: 0.32 }} initial={false}>
        <Heart className={cn("size-4", saved && "fill-rose-700 text-rose-700")} aria-hidden />
      </m.span>
      {compact ? null : saved ? "Saved" : "Save"}
    </button>
  );
}
