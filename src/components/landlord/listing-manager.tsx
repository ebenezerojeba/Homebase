"use client";

import { ArrowLeft, ArrowRight, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api-client";
import { PHOTO_TAGS, PHOTO_TAG_LABELS } from "@/lib/marketplace";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { FileUpload } from "@/components/ui/file-upload";
import { FormError } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";

interface Media {
  id: string;
  url: string;
}

/** Photo manager: upload, label what each photo shows, reorder (first photo is the cover), delete. */
export function ListingPhotos({ listingId, images, floorPlans, captions, tags = [], endpoint }: { listingId: string; images: Media[]; floorPlans: Media[]; captions: string[]; tags?: string[]; endpoint?: string }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const url = endpoint ?? `/api/listings/${listingId}`;
  const tagOf = (i: number) => tags[i] ?? "other";

  async function save(nextImages: Media[], nextPlans: Media[], nextCaptions: string[], nextTags: string[] = nextImages.map((m) => tagOf(images.findIndex((x) => x.id === m.id)))) {
    setBusy(true);
    try {
      await api(url, { body: { action: "media", imageAssetIds: nextImages.map((i) => i.id), floorPlanAssetIds: nextPlans.map((p) => p.id), imageCaptions: nextCaptions, imageTags: nextTags } });
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't update photos");
    } finally {
      setBusy(false);
    }
  }
  async function remove(id: string, isPlan: boolean) {
    setBusy(true);
    try {
      await api(`/api/assets/${id}`, { method: "DELETE" });
      if (!isPlan) {
        const idx = images.findIndex((i) => i.id === id);
        await save(images.filter((i) => i.id !== id), floorPlans, captions.filter((_, j) => j !== idx));
      } else router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't delete");
    } finally {
      setBusy(false);
    }
  }
  function move(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= images.length) return;
    const next = [...images];
    [next[i], next[j]] = [next[j]!, next[i]!];
    const caps = [...captions];
    [caps[i], caps[j]] = [caps[j] ?? "", caps[i] ?? ""];
    void save(next, floorPlans, caps);
  }

  return (
    <div className="space-y-5" aria-busy={busy}>
      {images.length ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {images.map((img, i) => (
            <li key={img.id} className="overflow-hidden rounded-xl border border-cream-300 bg-white">
              <div className="relative aspect-[4/3] bg-cream-200">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img.url} alt={`Photo ${i + 1}`} className="size-full object-cover" loading="lazy" />
                {i === 0 ? <span className="absolute left-2 top-2 rounded-md bg-ink-900/80 px-1.5 py-0.5 text-[11px] font-bold text-white">Cover</span> : null}
              </div>
              <div className="flex items-center justify-between gap-1 p-1.5">
                <div className="flex gap-1">
                  <button type="button" disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label="Move earlier" className="grid size-8 place-items-center rounded-lg hover:bg-cream-100 disabled:opacity-30"><ArrowLeft className="size-4" /></button>
                  <button type="button" disabled={busy || i === images.length - 1} onClick={() => move(i, 1)} aria-label="Move later" className="grid size-8 place-items-center rounded-lg hover:bg-cream-100 disabled:opacity-30"><ArrowRight className="size-4" /></button>
                </div>
                <button type="button" disabled={busy} onClick={() => remove(img.id, false)} aria-label="Delete photo" className="grid size-8 place-items-center rounded-lg text-ink-500 hover:bg-rose-50 hover:text-rose-700"><Trash2 className="size-4" /></button>
              </div>
              <label className="block px-1.5 pb-1.5">
                <span className="sr-only">What photo {i + 1} shows</span>
                <select
                  value={tagOf(i)}
                  disabled={busy}
                  onChange={(e) => void save(images, floorPlans, captions, images.map((_, j) => (j === i ? e.target.value : tagOf(j))))}
                  className="h-8 w-full rounded-lg border border-cream-300 bg-white px-2 text-xs text-ink-800"
                >
                  {PHOTO_TAGS.map((t) => <option key={t} value={t}>{PHOTO_TAG_LABELS[t]}</option>)}
                </select>
              </label>
            </li>
          ))}
        </ul>
      ) : null}
      <FileUpload kind="listing_image" listingId={listingId} accept="image/jpeg,image/png,image/webp" multiple max={Math.max(0, 30 - images.length)} label="Add photos" hint="Genuine photos of this property only: outside, rooms, kitchen, bathroom and compound · at least 3 · no stock, edited or AI-generated images" onChange={() => router.refresh()} />
      <div className="space-y-2">
        <p className="text-sm font-semibold text-ink-800">Floor plans (optional)</p>
        {floorPlans.length ? (
          <ul className="flex flex-wrap gap-2">
            {floorPlans.map((p, i) => (
              <li key={p.id} className="flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm ring-1 ring-cream-300">
                <a href={p.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-emerald-700 hover:underline">Floor plan {i + 1}</a>
                <button type="button" onClick={() => remove(p.id, true)} aria-label={`Delete floor plan ${i + 1}`} className="text-ink-400 hover:text-rose-700"><Trash2 className="size-4" /></button>
              </li>
            ))}
          </ul>
        ) : null}
        <FileUpload kind="listing_floor_plan" listingId={listingId} accept="image/jpeg,image/png,image/webp" max={Math.max(0, 10 - floorPlans.length)} label="Add a floor plan image" hint="JPG, PNG or WebP" onChange={() => router.refresh()} />
      </div>
    </div>
  );
}

export function AuthorityUpload({ listingId, uploaded, direct = false }: { listingId: string; uploaded: boolean; direct?: boolean }) {
  const router = useRouter();
  return (
    <div className="space-y-2">
      {uploaded ? <p className="text-sm font-semibold text-emerald-700">{direct ? "Ownership document" : "Authority document"} uploaded (private).</p> : null}
      <FileUpload kind="listing_authority_document" listingId={listingId} max={3} label={uploaded ? "Upload another document" : direct ? "Upload proof of ownership" : "Upload letter of authority"} hint={direct ? "e.g. Certificate of Occupancy, deed of assignment, Governor's consent or a recent land-use charge receipt · only Homebase reviewers can see it" : "PDF or photo · only Homebase reviewers can see it"} onChange={() => router.refresh()} />
    </div>
  );
}

export function SubmitListingDialog({ listingId, label = "Submit for publishing" }: { listingId: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const [charges, setCharges] = useState(false);
  const [authority, setAuthority] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const toast = useToast();
  return (
    <Dialog open={open} onOpenChange={setOpen} title="Publish this listing" description="Please confirm both statements. False listings are removed and accounts suspended." trigger={<Button>{label}</Button>}>
      <div className="space-y-3 text-sm text-ink-800">
        <label className="flex items-start gap-3"><input type="checkbox" checked={charges} onChange={(e) => setCharges(e.target.checked)} className="mt-0.5 size-4 accent-emerald-700" /> The cost breakdown lists every charge a tenant will pay to move in. Nothing extra will be asked for.</label>
        <label className="flex items-start gap-3"><input type="checkbox" checked={authority} onChange={(e) => setAuthority(e.target.checked)} className="mt-0.5 size-4 accent-emerald-700" /> I own this property or am authorised in writing by the owner to let it.</label>
        <FormError message={error} />
        <Button
          className="w-full"
          loading={busy}
          disabled={!charges || !authority}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              const r = await api<{ status: string }>(`/api/listings/${listingId}`, { body: { action: "submit", attestCharges: true, attestAuthority: true } });
              toast.success(r.status === "published" ? "Your listing is live" : "Submitted. We'll review it shortly — usually within a day.");
              setOpen(false);
              router.refresh();
            } catch (e) {
              setError(e instanceof Error ? e.message : "Couldn't submit");
            } finally {
              setBusy(false);
            }
          }}
        >
          Confirm and submit
        </Button>
      </div>
    </Dialog>
  );
}

export function ListingStateButton({ listingId, action, label, tone = "outline", confirm }: { listingId: string; action: "pause" | "mark_let" | "remove" | "confirm"; label: string; tone?: "outline" | "danger" | "secondary" | "primary"; confirm?: string }) {
  const router = useRouter();
  const toast = useToast();
  const run = async () => {
    await api(`/api/listings/${listingId}`, { body: { action } });
    toast.success(action === "confirm" ? "Thanks. Price and availability confirmed." : "Listing updated");
    if (action === "remove") router.push("/landlord/listings");
    else router.refresh();
  };
  if (confirm) {
    return <ConfirmDialog trigger={<Button variant={tone === "danger" ? "danger" : tone}>{label}</Button>} title={label} description={confirm} confirmLabel={label} tone={tone === "danger" ? "danger" : "primary"} onConfirm={run} />;
  }
  return (
    <Button variant={tone === "danger" ? "danger" : tone} onClick={() => run().catch((e) => toast.error(e instanceof Error ? e.message : "Couldn't update"))}>
      {label}
    </Button>
  );
}

/** Add inspection slots: pick a date, times, and repeat for N weeks. */
export function SlotManager({ listingId, slots }: { listingId: string; slots: { id: string; startsAt: string; durationMinutes: number; booking: string | null }[] }) {
  const [date, setDate] = useState("");
  const [times, setTimes] = useState("10:00, 14:00");
  const [duration, setDuration] = useState("30");
  const [weeks, setWeeks] = useState("1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const toast = useToast();
  return (
    <div className="space-y-4">
      <form
        className="grid gap-3 sm:grid-cols-[1fr_1fr_120px_120px_auto]"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          if (!date) return setError("Pick a date");
          const ts = times.split(",").map((t) => t.trim()).filter((t) => /^\d{1,2}:\d{2}$/.test(t));
          if (!ts.length) return setError("Enter times like 10:00, 14:30");
          const starts: string[] = [];
          for (let w = 0; w < Math.min(8, Number(weeks) || 1); w++) {
            for (const t of ts) {
              const [h, m] = t.split(":").map(Number);
              const d = new Date(`${date}T00:00:00+01:00`);
              d.setUTCDate(d.getUTCDate() + w * 7);
              // Times are Lagos time (WAT, UTC+1).
              d.setUTCHours(h! - 1, m!, 0, 0);
              starts.push(d.toISOString());
            }
          }
          setBusy(true);
          try {
            const r = await api<{ created: number }>(`/api/listings/${listingId}/slots`, { body: { starts: starts.slice(0, 60), durationMinutes: Number(duration) } });
            toast.success(r.created ? `${r.created} time${r.created === 1 ? "" : "s"} added` : "No new times added (past or duplicate)");
            router.refresh();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Couldn't add times");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="text-xs font-semibold text-ink-600">Date<input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 h-10 w-full rounded-xl border border-cream-300 px-3 text-sm font-normal" /></label>
        <label className="text-xs font-semibold text-ink-600">Times (Lagos time)<input value={times} onChange={(e) => setTimes(e.target.value)} className="mt-1 h-10 w-full rounded-xl border border-cream-300 px-3 text-sm font-normal" /></label>
        <label className="text-xs font-semibold text-ink-600">Length<select value={duration} onChange={(e) => setDuration(e.target.value)} className="mt-1 h-10 w-full rounded-xl border border-cream-300 bg-white px-2 text-sm font-normal">{[15, 30, 45, 60].map((d) => <option key={d} value={d}>{d} min</option>)}</select></label>
        <label className="text-xs font-semibold text-ink-600">Repeat<select value={weeks} onChange={(e) => setWeeks(e.target.value)} className="mt-1 h-10 w-full rounded-xl border border-cream-300 bg-white px-2 text-sm font-normal">{[1, 2, 3, 4].map((w) => <option key={w} value={w}>{w === 1 ? "Once" : `${w} weeks`}</option>)}</select></label>
        <div className="flex items-end"><Button type="submit" loading={busy} className="h-10">Add times</Button></div>
      </form>
      <FormError message={error} />
      {slots.length ? (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {slots.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 text-sm ring-1 ring-cream-300">
              <span>
                <span className="font-semibold text-ink-900">{new Date(s.startsAt).toLocaleString("en-NG", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" })}</span>
                <span className="block text-xs text-ink-500">{s.durationMinutes} min · {s.booking ? `booked (${s.booking})` : "open"}</span>
              </span>
              <button
                type="button"
                aria-label="Remove time"
                className="text-ink-400 hover:text-rose-700"
                onClick={async () => {
                  if (s.booking && !window.confirm("Someone has booked this time. Removing it cancels their inspection and notifies them. Continue?")) return;
                  try {
                    await api(`/api/viewing-slots/${s.id}`, { method: "DELETE" });
                    router.refresh();
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : "Couldn't remove");
                  }
                }}
              >
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-600">No upcoming inspection times. Add some so renters can book.</p>
      )}
    </div>
  );
}

/** Landlord/seeker booking actions. */
export function BookingActions({ id, status, isLandlord, past }: { id: string; status: string; isLandlord: boolean; past: boolean }) {
  const [busy, setBusy] = useState<string | null>(null);
  const router = useRouter();
  const toast = useToast();
  async function act(action: string, extra: Record<string, string> = {}) {
    setBusy(action);
    try {
      await api(`/api/viewings/${id}`, { body: { action, ...extra } });
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't update");
    } finally {
      setBusy(null);
    }
  }
  return (
    <div className="flex flex-wrap gap-2">
      {isLandlord && status === "requested" ? (
        <>
          <Button size="sm" loading={busy === "confirm"} onClick={() => act("confirm")}>Confirm</Button>
          <Button size="sm" variant="outline" loading={busy === "decline"} onClick={() => act("decline")}>Decline</Button>
        </>
      ) : null}
      {isLandlord && status === "confirmed" && past ? (
        <>
          <Button size="sm" variant="secondary" loading={busy === "complete"} onClick={() => act("complete")}>Took place</Button>
          <Button size="sm" variant="outline" loading={busy === "no_show"} onClick={() => act("no_show")}>Didn&apos;t show</Button>
        </>
      ) : null}
      {(status === "requested" || status === "confirmed") && !past ? <Button size="sm" variant="ghost" loading={busy === "cancel"} onClick={() => act("cancel")}>Cancel</Button> : null}
    </div>
  );
}

export function ApplicationActions({ id, status, isLandlord }: { id: string; status: string; isLandlord: boolean }) {
  const [busy, setBusy] = useState<string | null>(null);
  const router = useRouter();
  const toast = useToast();
  async function act(action: string) {
    setBusy(action);
    try {
      await api(`/api/applications/${id}`, { body: { action } });
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't update");
    } finally {
      setBusy(null);
    }
  }
  if (!["submitted", "reviewing"].includes(status)) return null;
  return isLandlord ? (
    <div className="flex flex-wrap gap-2">
      {status === "submitted" ? <Button size="sm" variant="ghost" loading={busy === "reviewing"} onClick={() => act("reviewing")}>Mark reviewing</Button> : null}
      <Button size="sm" loading={busy === "accept"} onClick={() => act("accept")}>Accept</Button>
      <Button size="sm" variant="outline" loading={busy === "decline"} onClick={() => act("decline")}>Decline</Button>
    </div>
  ) : (
    <Button size="sm" variant="ghost" loading={busy === "withdraw"} onClick={() => act("withdraw")}>Withdraw</Button>
  );
}
