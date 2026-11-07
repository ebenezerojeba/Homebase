"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";

const TOPICS = [
  ["electricity", "Electricity"],
  ["water", "Water"],
  ["roads", "Roads"],
  ["security", "Security"],
  ["flooding", "Flooding"],
  ["transport", "Transport"],
  ["other", "Other"],
] as const;

export function CommunityNoteForm({ city, neighbourhood }: { city: string; neighbourhood: string }) {
  const [open, setOpen] = useState(false);
  const [topic, setTopic] = useState("electricity");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const router = useRouter();
  if (!open) {
    return <button type="button" onClick={() => setOpen(true)} className="mt-3 text-sm font-semibold text-emerald-700 hover:underline">Share your experience of {neighbourhood}</button>;
  }
  return (
    <form
      className="mt-3 space-y-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await api("/api/community-notes", { body: { city, neighbourhood, topic, body } });
          toast.success("Thanks for sharing");
          setOpen(false);
          setBody("");
          router.refresh();
        } catch (err) {
          setError(err instanceof Error ? err.message : "Couldn't save");
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="sr-only" htmlFor="note-topic">Topic</label>
      <select id="note-topic" value={topic} onChange={(e) => setTopic(e.target.value)} className="h-10 w-full rounded-xl border border-cream-300 bg-white px-3 text-sm">
        {TOPICS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
      <label className="sr-only" htmlFor="note-body">Your note</label>
      <textarea id="note-body" value={body} onChange={(e) => setBody(e.target.value)} rows={3} maxLength={500} required minLength={10} placeholder="e.g. Power is usually steady in the evenings; the main road floods after heavy rain." className="block w-full rounded-xl border border-cream-300 p-3 text-sm" />
      <p className="text-xs text-ink-500">Share your own experience. Don&apos;t include names, phone numbers or anything about specific people.</p>
      <FormError message={error} />
      <div className="flex gap-2">
        <Button type="submit" size="sm" loading={busy}>Post note</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  );
}
