"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormError } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";

type Variant = "primary" | "outline" | "danger" | "secondary" | "ghost";

/**
 * One admin action button. With `noteLabel` it opens a dialog asking for a note (required when
 * `noteRequired`), which is sent as `note` and shown to the affected user where relevant.
 */
export function AdminAction({ url, body, label, variant = "outline", noteLabel, noteRequired, extra }: { url: string; body: Record<string, unknown>; label: string; variant?: Variant; noteLabel?: string; noteRequired?: boolean; extra?: { name: string; label: string; options: [string, string][] } }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [extraVal, setExtraVal] = useState(extra?.options[0]?.[0] ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const toast = useToast();
  async function run(withNote?: string) {
    setBusy(true);
    setError(null);
    try {
      await api(url, { body: { ...body, ...(withNote ? { note: withNote } : {}), ...(extra ? { [extra.name]: extraVal } : {}) } });
      toast.success("Done");
      setOpen(false);
      setNote("");
      router.refresh();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed";
      if (open) setError(msg);
      else toast.error(msg);
    } finally {
      setBusy(false);
    }
  }
  if (!noteLabel && !extra) return <Button size="sm" variant={variant} loading={busy} onClick={() => run()}>{label}</Button>;
  return (
    <Dialog open={open} onOpenChange={setOpen} title={label} size="sm" trigger={<Button size="sm" variant={variant}>{label}</Button>}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (noteRequired && !note.trim()) return setError("A note is required");
          void run(note.trim() || undefined);
        }}
      >
        {extra ? (
          <label className="block text-sm font-medium text-ink-800">{extra.label}
            <select value={extraVal} onChange={(e) => setExtraVal(e.target.value)} className="mt-1 h-10 w-full rounded-xl border border-cream-300 bg-white px-3 text-sm">{extra.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </label>
        ) : null}
        {noteLabel ? (
          <label className="block text-sm font-medium text-ink-800">{noteLabel}{noteRequired ? " *" : " (optional)"}
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={1000} className="mt-1 block w-full rounded-xl border border-cream-300 p-3 text-sm" />
          </label>
        ) : null}
        <FormError message={error} />
        <Button type="submit" variant={variant === "outline" || variant === "ghost" ? "primary" : variant} loading={busy} className="w-full">{label}</Button>
      </form>
    </Dialog>
  );
}
