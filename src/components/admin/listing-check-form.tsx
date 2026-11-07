"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormError } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";

const METHODS: Record<string, [string, string][]> = {
  contact: [["phone", "Phone call"], ["whatsapp", "WhatsApp"], ["in_person", "In person"], ["email", "Email"]],
  ownership: [["documents", "Document review"]],
  inspection: [["site_visit", "Site visit"], ["in_person", "In person with the landlord"]],
};

/** Records one verification check. Staff must say how it was done; the note stays internal. */
export function ListingCheckForm({ listingId, check, title, done }: { listingId: string; check: "contact" | "ownership" | "inspection"; title: string; done: boolean }) {
  const [open, setOpen] = useState(false);
  const [method, setMethod] = useState(METHODS[check]![0]![0]);
  const [note, setNote] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const toast = useToast();
  return (
    <Dialog open={open} onOpenChange={setOpen} title={`${done ? "Update" : "Record"}: ${title}`} size="sm" trigger={<Button size="sm" variant={done ? "ghost" : "primary"}>{done ? "Update" : "Record check"}</Button>}>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (note.trim().length < 5) return setError("Describe what you checked (at least a few words)");
          setBusy(true);
          setError(null);
          try {
            await api(`/api/admin/listings/${listingId}`, { body: { action: "check", check, method, note: note.trim(), confirmedPriceAndAvailability: check === "contact" ? confirmed : undefined } });
            toast.success("Check recorded");
            setOpen(false);
            router.refresh();
          } catch (e2) {
            setError(e2 instanceof Error ? e2.message : "Couldn't record");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="block text-sm font-medium text-ink-800">How
          <select value={method} onChange={(e) => setMethod(e.target.value)} className="mt-1 h-10 w-full rounded-xl border border-cream-300 bg-white px-3 text-sm">
            {METHODS[check]!.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label className="block text-sm font-medium text-ink-800">What you checked (internal)
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={1000} className="mt-1 block w-full rounded-xl border border-cream-300 p-3 text-sm" placeholder={check === "contact" ? "e.g. Called the number on the landlord's account; they confirmed the flat, rent and charges" : check === "ownership" ? "e.g. C of O in the owner's name matches the address; ID matches the account" : "e.g. Visited 5 Nov; rooms, kitchen and meter match the photos and description"} />
        </label>
        {check === "contact" ? (
          <label className="flex items-start gap-2 text-sm text-ink-800">
            <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-0.5 size-4 accent-emerald-700" />
            The landlord confirmed today that it&apos;s available at the listed price and charges
          </label>
        ) : null}
        <FormError message={error} />
        <Button type="submit" loading={busy} className="w-full">Save check</Button>
      </form>
    </Dialog>
  );
}
