"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { FileUpload, type UploadedFile } from "@/components/ui/file-upload";
import { FormError } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";

const TYPES = [
  ["identity", "Identity", "A government ID (NIN slip, passport, driver's licence or voter's card). Verified landlords publish without waiting for review."],
  ["ownership", "Property ownership", "Certificate of occupancy, deed of assignment, governor's consent, or a recent utility bill in your name for this property."],
  ["authority", "Authority to let", "A signed letter from the owner authorising you to let this property, with a copy of their ID."],
  ["address", "Address check", "Ownership documents plus a recent utility bill showing the property address. We may visit or video-call to confirm."],
] as const;

export function VerificationForm({ listings, identityDone, allowProperty }: { listings: { id: string; title: string }[]; identityDone: boolean; allowProperty: boolean }) {
  const [type, setType] = useState<string>(identityDone ? "ownership" : "identity");
  const [listingId, setListingId] = useState(listings[0]?.id ?? "");
  const [docs, setDocs] = useState<UploadedFile[]>([]);
  const [note, setNote] = useState("");
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [key, setKey] = useState(0);
  const router = useRouter();
  const toast = useToast();
  const types = TYPES.filter(([t]) => (t === "identity" ? !identityDone : allowProperty));

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await api("/api/verification", { body: { type, listingId: type === "identity" ? undefined : listingId || undefined, documentAssetIds: docs.map((d) => d.id), note: note.trim() || undefined } });
          toast.success("Submitted. We'll review it and let you know.");
          setDocs([]);
          setNote("");
          setKey((k) => k + 1);
          router.refresh();
        } catch (err) {
          setError(err instanceof Error ? err.message : "Couldn't submit");
        } finally {
          setBusy(false);
        }
      }}
    >
      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="mb-1 text-sm font-medium text-ink-800">What would you like to verify?</legend>
        {types.map(([t, l, d]) => (
          <label key={t} className="flex cursor-pointer gap-3 rounded-xl border border-cream-300 p-3 text-sm has-[:checked]:border-emerald-600 has-[:checked]:bg-emerald-50">
            <input type="radio" name="vtype" checked={type === t} onChange={() => setType(t)} className="mt-1 accent-emerald-700" />
            <span><span className="block font-semibold text-ink-900">{l}</span><span className="text-ink-600">{d}</span></span>
          </label>
        ))}
      </fieldset>
      {type !== "identity" ? (
        listings.length ? (
          <label className="block text-sm font-medium text-ink-800">Listing
            <select value={listingId} onChange={(e) => setListingId(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-cream-300 bg-white px-3 text-sm font-normal">{listings.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}</select>
          </label>
        ) : (
          <p className="text-sm text-ink-600">Create a listing first, then verify it here.</p>
        )
      ) : null}
      <FileUpload key={key} kind="verification_document" multiple max={6} label="Attach documents" hint="PDF or photo · up to 4 MB each · private" onChange={setDocs} onBusyChange={setUploading} />
      <label className="block text-sm font-medium text-ink-800">Note for the reviewer (optional)<textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={1000} className="mt-1 block w-full rounded-xl border border-cream-300 p-3 text-sm font-normal" /></label>
      <p className="text-xs text-ink-500">Documents are visible only to you and authorised Homebase reviewers, and are deleted automatically after the review is complete. We never show them to renters.</p>
      <FormError message={error} />
      <Button type="submit" loading={busy} disabled={uploading || !docs.length || (type !== "identity" && !listingId)}>Submit for review</Button>
    </form>
  );
}
