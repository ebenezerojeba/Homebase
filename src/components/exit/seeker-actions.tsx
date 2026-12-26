"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { InspectionBadge } from "@/components/exit/labels";
import { Button, buttonClass } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox, Field, FormError, Input, Textarea } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { api, useAction } from "@/lib/api-client";
import { formatDateTime } from "@/lib/dates";
import type { AvailabilityWindow, ExitInspectionStatus } from "@/lib/exit-connect";
import { VisitTimePicker, visitInstant, type VisitTime } from "./visit-time";

interface Props {
  id: string;
  title: string;
  signedInAs: "tenant" | "landlord" | "admin" | null;
  canEnquire: boolean;
  canInspect: boolean;
  approvalPending: boolean;
  windows: AvailabilityWindow[];
  enquiry: { interested: boolean; conversationId: string | null } | null;
  inspection: { status: ExitInspectionStatus; startsAt: string } | null;
  now: number;
}

/** The two things a seeker can do: contact the owner, and ask to visit. */
export function SeekerActions(p: Props) {
  if (!p.signedInAs) {
    if (!p.canEnquire) return <p className="text-sm text-ink-700">This home isn&apos;t taking new enquiries right now. <Link href="/exit-connect" className="font-semibold text-emerald-700 underline underline-offset-4">See other upcoming vacancies</Link></p>;
    return (
      <div className="space-y-2">
        <Link href={`/login?next=/exit-connect/${p.id}`} className={buttonClass("primary", "lg", "w-full")}>Contact Listing Owner</Link>
        <Link href={`/login?next=/exit-connect/${p.id}`} className={buttonClass("outline", "lg", "w-full")}>Request Inspection</Link>
        <p className="pt-1 text-sm text-ink-600">You&apos;ll be asked to sign in first. <Link href="/register?role=tenant" className="font-semibold text-emerald-700 underline underline-offset-4">Create a free account</Link></p>
      </div>
    );
  }
  if (p.signedInAs !== "tenant") return <p className="text-sm text-ink-700">Sign in with a renter account to contact the owner or visit.</p>;
  const openVisit = p.inspection && ["requested", "reschedule_proposed", "confirmed"].includes(p.inspection.status) ? p.inspection : null;
  return (
    <div className="space-y-2">
      {p.enquiry?.conversationId ? (
        <Link href={`/tenant/messages/${p.enquiry.conversationId}`} className={buttonClass("primary", "lg", "w-full")}>Open your chat</Link>
      ) : null}
      {p.canEnquire && (!p.enquiry || !p.enquiry.interested) ? <ContactDialog {...p} /> : null}
      {p.enquiry?.interested ? <p className="text-sm text-ink-700">You&apos;ve asked to be considered as the next tenant. The landlord decides.</p> : null}
      {openVisit ? (
        <div className="rounded-xl bg-cream-100 p-3 text-sm">
          <InspectionBadge status={openVisit.status} />
          <p className="mt-1.5 font-semibold text-ink-900">{formatDateTime(openVisit.startsAt)}</p>
          <Link href="/tenant/exit-connect/inspections" className="font-semibold text-emerald-700 underline underline-offset-4">Manage this visit</Link>
        </div>
      ) : p.canInspect ? (
        <VisitDialog {...p} />
      ) : p.approvalPending ? (
        <>
          <Button variant="outline" size="lg" className="w-full" disabled aria-describedby="visit-why">Request Inspection</Button>
          <p id="visit-why" className="text-sm text-ink-600">Visits open once the landlord approves. Contact the owner and we&apos;ll tell you when that happens.</p>
        </>
      ) : null}
      {!p.canEnquire && !openVisit ? <p className="text-sm text-ink-700">This home isn&apos;t taking new enquiries right now.</p> : null}
    </div>
  );
}

function ContactDialog({ id, title, enquiry }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState(enquiry ? "I'd like to be considered as the next tenant." : `Hello, I'm interested in "${title}". Is it still going to be free?`);
  const [interested, setInterested] = useState(Boolean(enquiry));
  const [moveInDate, setMoveIn] = useState("");
  const [occupants, setOccupants] = useState("");
  const send = useAction(
    () => api<{ conversationId: string }>(`/api/exit-connect/listings/${id}/enquiries`, { body: { message, interested, moveInDate: moveInDate || undefined, occupants: occupants ? Number(occupants) : undefined } }),
    { success: "Message sent", refresh: false, onSuccess: (r) => router.push(`/tenant/messages/${r.conversationId}`) },
  );
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title={enquiry ? "Ask to be the next tenant" : "Contact the listing owner"}
      description="Your message goes to their Homebase inbox. They don't see your phone number or email."
      trigger={<Button variant={enquiry ? "outline" : "primary"} size="lg" className="w-full">{enquiry ? "Ask to be the next tenant" : "Contact Listing Owner"}</Button>}
    >
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void send.run(); }}>
        <Field label="Message" error={send.fieldErrors.message} required>{(f) => <Textarea {...f} value={message} onChange={(e) => setMessage(e.target.value)} rows={4} maxLength={1500} />}</Field>
        <Checkbox checked={interested} onChange={(e) => setInterested(e.target.checked)} label="I'd like to be considered as the next tenant" description="The landlord will see your first name, message and the details below." />
        {interested ? (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Move-in date" error={send.fieldErrors.moveInDate}>{(f) => <Input {...f} type="date" value={moveInDate} onChange={(e) => setMoveIn(e.target.value)} />}</Field>
            <Field label="People moving in" error={send.fieldErrors.occupants}>{(f) => <Input {...f} type="number" min={1} max={20} value={occupants} onChange={(e) => setOccupants(e.target.value)} />}</Field>
          </div>
        ) : null}
        <p className="border-l-2 border-amber-700 pl-3 text-sm text-ink-700">Never pay the outgoing tenant. Rent and deposits go to the landlord, after you&apos;ve met and signed.</p>
        <FormError message={send.error} />
        <Button type="submit" size="lg" loading={send.pending} className="w-full">Send message</Button>
      </form>
    </Dialog>
  );
}

function VisitDialog({ id, windows, now }: Props) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<VisitTime>({ date: "", time: "" });
  const [note, setNote] = useState("");
  const book = useAction(
    () => api(`/api/exit-connect/listings/${id}/inspections`, { body: { startsAt: visitInstant(at), note: note.trim() || undefined } }),
    { onSuccess: () => { toast.success("Inspection requested. We'll tell you when it's confirmed."); setOpen(false); } },
  );
  return (
    <Dialog open={open} onOpenChange={setOpen} title="Request an inspection" description="The person living there confirms the time. You'll get the street address once they do." trigger={<Button variant="outline" size="lg" className="w-full">Request Inspection</Button>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void book.run(); }}>
        <VisitTimePicker windows={windows} value={at} onChange={setAt} now={now} />
        {book.fieldErrors.startsAt ? <p className="text-sm font-medium text-rose-700">{book.fieldErrors.startsAt[0]}</p> : null}
        <Field label="Anything they should know? (optional)" error={book.fieldErrors.note}>{(f) => <Textarea {...f} value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} />}</Field>
        <p className="border-l-2 border-amber-700 pl-3 text-sm text-ink-700">Visits are free. Don&apos;t pay anyone before or during one.</p>
        <FormError message={book.error} />
        <Button type="submit" size="lg" loading={book.pending} className="w-full">Request this time</Button>
      </form>
    </Dialog>
  );
}
