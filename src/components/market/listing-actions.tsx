"use client";

import { CalendarCheck, FileText, MessageSquare } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api-client";
import { Button, buttonClass } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormError } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";

const input = "block w-full rounded-xl border border-cream-300 bg-white px-3 py-2.5 text-sm text-ink-900 focus:border-emerald-600 focus:outline-none focus:ring-3 focus:ring-emerald-600/15";

interface Slot {
  id: string;
  startsAt: string;
  durationMinutes: number;
}

/**
 * Seeker actions on a listing. Contact always happens inside Homebase chat — no phone numbers are shown.
 * `viewerRole` null = signed out; landlords/admins see a notice instead of the buttons.
 */
export function ListingActions({ listingId, title, viewerRole, isOwner, status }: { listingId: string; title: string; viewerRole: "tenant" | "landlord" | "admin" | null; isOwner: boolean; status: string }) {
  if (isOwner) {
    return (
      <div className="space-y-2 rounded-2xl border border-cream-300 bg-white p-5 shadow-card">
        <p className="font-bold text-ink-900">This is your listing</p>
        <Link href={`/landlord/listings/${listingId}`} className={buttonClass("primary", "md", "w-full")}>Manage listing</Link>
      </div>
    );
  }
  if (status !== "published") {
    return <div className="rounded-2xl border border-cream-300 bg-white p-5 text-sm text-ink-700 shadow-card">{status === "let" ? "This home has been let." : "This listing isn't taking enquiries right now."}</div>;
  }
  if (!viewerRole) {
    return (
      <div className="space-y-3 rounded-2xl border border-cream-300 bg-white p-5 shadow-card">
        <p className="font-bold text-ink-900">Interested in this home?</p>
        <p className="text-sm text-ink-600">Sign in to message the landlord, book an inspection or apply. Your phone number stays private.</p>
        <Link href={`/login?next=/homes/${listingId}`} className={buttonClass("primary", "md", "w-full")}>Sign in to contact</Link>
        <Link href={`/register?next=/homes/${listingId}`} className={buttonClass("outline", "md", "w-full")}>Create a free account</Link>
      </div>
    );
  }
  if (viewerRole !== "tenant") {
    return <div className="rounded-2xl border border-cream-300 bg-white p-5 text-sm text-ink-700 shadow-card">Sign in with a home-seeker account to contact the landlord.</div>;
  }
  return (
    <div className="space-y-3 rounded-2xl border border-cream-300 bg-white p-5 shadow-card">
      <p className="font-bold text-ink-900">Interested in this home?</p>
      <EnquireDialog listingId={listingId} title={title} />
      <BookInspectionDialog listingId={listingId} />
      <ApplyDialog listingId={listingId} />
      <p className="text-xs text-ink-500">Never pay anything before you&apos;ve inspected the property and confirmed who owns it. <Link href="/safety" className="font-semibold text-emerald-700 hover:underline">Safety tips</Link></p>
    </div>
  );
}

function EnquireDialog({ listingId, title }: { listingId: string; title: string }) {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState(`Hello, I'm interested in "${title}". Is it still available?`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  return (
    <Dialog open={open} onOpenChange={setOpen} title="Message the landlord" description="Your message goes to the landlord's Homebase inbox. Don't share bank details or pay anything in chat." trigger={<Button className="w-full"><MessageSquare className="size-4" aria-hidden /> Message landlord</Button>}>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            const r = await api<{ conversationId: string }>(`/api/listings/${listingId}/enquire`, { body: { message: msg } });
            router.push(`/tenant/messages/${r.conversationId}`);
          } catch (err) {
            setError(err instanceof Error ? err.message : "Couldn't send");
            setBusy(false);
          }
        }}
      >
        <label className="sr-only" htmlFor="enq-msg">Message</label>
        <textarea id="enq-msg" value={msg} onChange={(e) => setMsg(e.target.value)} rows={4} maxLength={2000} className={input} />
        <FormError message={error} />
        <Button type="submit" loading={busy} className="w-full">Send message</Button>
      </form>
    </Dialog>
  );
}

function BookInspectionDialog({ listingId }: { listingId: string }) {
  const [open, setOpen] = useState(false);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [slotId, setSlotId] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  return (
    <Dialog
      open={open}
      onOpenChange={async (o) => {
        setOpen(o);
        setError(null);
        if (o) {
          setSlots(null);
          try {
            setSlots((await api<{ items: Slot[] }>(`/api/listings/${listingId}/slots`)).items);
          } catch (err) {
            setError(err instanceof Error ? err.message : "Couldn't load times");
            setSlots([]);
          }
        }
      }}
      title="Book an inspection"
      description="Pick a time the landlord has made available. They'll confirm, and the exact address is shared once confirmed."
      trigger={<Button variant="outline" className="w-full"><CalendarCheck className="size-4" aria-hidden /> Book inspection</Button>}
    >
      {slots === null ? (
        <p className="text-sm text-ink-500">Loading available times…</p>
      ) : slots.length === 0 ? (
        <p className="text-sm text-ink-700">No inspection times are open right now. Message the landlord to ask for one.</p>
      ) : (
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!slotId) return setError("Choose a time");
            setBusy(true);
            setError(null);
            try {
              await api("/api/viewings", { body: { slotId, note: note.trim() || undefined } });
              toast.success("Inspection requested. You'll be notified when the landlord confirms.");
              setOpen(false);
            } catch (err) {
              setError(err instanceof Error ? err.message : "Couldn't book");
            } finally {
              setBusy(false);
            }
          }}
        >
          <fieldset className="grid max-h-72 gap-2 overflow-y-auto sm:grid-cols-2">
            <legend className="sr-only">Available times</legend>
            {slots.map((s) => (
              <label key={s.id} className="flex cursor-pointer items-center gap-2 rounded-xl border border-cream-300 px-3 py-2 text-sm has-[:checked]:border-emerald-600 has-[:checked]:bg-emerald-50">
                <input type="radio" name="slot" value={s.id} checked={slotId === s.id} onChange={() => setSlotId(s.id)} className="accent-emerald-700" />
                <span>
                  <span className="block font-semibold text-ink-900">{new Date(s.startsAt).toLocaleDateString("en-NG", { weekday: "short", day: "numeric", month: "short" })}</span>
                  <span className="text-ink-600">{new Date(s.startsAt).toLocaleTimeString("en-NG", { hour: "numeric", minute: "2-digit" })} · {s.durationMinutes} min</span>
                </span>
              </label>
            ))}
          </fieldset>
          <label className="block text-sm font-medium text-ink-800">
            Note for the landlord (optional)
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={1000} className={`${input} mt-1`} />
          </label>
          <FormError message={error} />
          <Button type="submit" loading={busy} className="w-full">Request this time</Button>
        </form>
      )}
      {slots !== null && slots.length === 0 ? <FormError message={error} /> : null}
    </Dialog>
  );
}

function ApplyDialog({ listingId }: { listingId: string }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [moveInDate, setMoveInDate] = useState("");
  const [occupants, setOccupants] = useState("1");
  const [occupation, setOccupation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  return (
    <Dialog open={open} onOpenChange={setOpen} title="Apply for this home" description="The landlord sees your name, message and the details below — never your income or contact details." trigger={<Button variant="secondary" className="w-full"><FileText className="size-4" aria-hidden /> Apply</Button>}>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await api("/api/applications", { body: { listingId, message, moveInDate, occupants: Number(occupants), occupation: occupation.trim() || undefined } });
            toast.success("Application sent");
            setOpen(false);
          } catch (err) {
            setError(err instanceof Error ? err.message : "Couldn't apply");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="block text-sm font-medium text-ink-800">
          About you
          <textarea required minLength={20} value={message} onChange={(e) => setMessage(e.target.value)} rows={4} maxLength={2000} className={`${input} mt-1`} placeholder="Who will live here, what you do, why this home suits you" />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium text-ink-800">
            Move-in date
            <input type="date" required value={moveInDate} onChange={(e) => setMoveInDate(e.target.value)} className={`${input} mt-1`} />
          </label>
          <label className="block text-sm font-medium text-ink-800">
            Number of occupants
            <input type="number" min={1} max={20} required value={occupants} onChange={(e) => setOccupants(e.target.value)} className={`${input} mt-1`} />
          </label>
        </div>
        <label className="block text-sm font-medium text-ink-800">
          Occupation (optional)
          <input value={occupation} onChange={(e) => setOccupation(e.target.value)} maxLength={120} className={`${input} mt-1`} />
        </label>
        <FormError message={error} />
        <Button type="submit" loading={busy} className="w-full">Send application</Button>
      </form>
    </Dialog>
  );
}
