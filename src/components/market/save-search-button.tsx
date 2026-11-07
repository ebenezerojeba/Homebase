"use client";

import { BellPlus } from "lucide-react";
import { useState } from "react";
import { api } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

/** Saves the current filters (never income) and turns on new-listing alerts. */
export function SaveSearchButton({ query }: { query: Record<string, string> }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const toast = useToast();
  const name = [query.q, query.neighbourhood, query.city, query.state].filter(Boolean).join(", ") || "My home search";
  return (
    <Button
      variant="outline"
      loading={busy}
      disabled={done}
      onClick={async () => {
        setBusy(true);
        try {
          const { page: _page, ...rest } = query;
          await api("/api/saved-searches", { body: { name: name.slice(0, 80), query: rest, alerts: true } });
          setDone(true);
          toast.success("Search saved. We'll tell you when a matching home is listed.");
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "Couldn't save search");
        } finally {
          setBusy(false);
        }
      }}
    >
      <BellPlus className="size-4" aria-hidden /> {done ? "Search saved" : "Save search & get alerts"}
    </Button>
  );
}
