"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { Field, FormError, Input, Textarea } from "@/components/ui/form";
import { FileUpload, type UploadedFile } from "@/components/ui/file-upload";
import { useToast } from "@/components/ui/toast";
import { api, useAction } from "@/lib/api-client";
import { EXIT_MAX_PHOTOS, EXIT_MIN_PHOTOS, type ExitEnquiryStatus, type ExitInspectionStatus, type ExitStatus } from "@/lib/exit-connect";
import { VisitTimePicker, visitInstant, type VisitTime } from "./visit-time";

/* ---------------------------------- Photos ---------------------------------- */

export function PhotoManager({ listingId, images, title }: { listingId: string; images: { id: string; url: string }[]; title: string }) {
  const router = useRouter();
  const remove = useAction((id: string) => api(`/api/assets/${id}`, { method: "DELETE" }), { success: "Photo removed" });
  const left = EXIT_MAX_PHOTOS - images.length;
  return (
    <div className="space-y-4">
      {images.length ? (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-5">
          {images.map((i, n) => (
            <li key={i.id} className="relative aspect-square overflow-hidden rounded-xl bg-cream-200">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={i.url} alt={`Photo ${n + 1} of ${title}`} loading="lazy" className="size-full object-cover text-transparent" />
              {n === 0 ? <span className="absolute bottom-1.5 left-1.5 rounded-lg bg-white px-1.5 py-0.5 text-xs font-bold text-ink-900">Main photo</span> : null}
              <button type="button" disabled={remove.pending} onClick={() => void remove.run(i.id)} aria-label={`Remove photo ${n + 1}`} className="absolute right-1.5 top-1.5 grid size-9 place-items-center rounded-lg bg-ink-900/80 text-white hover:bg-rose-700"><X className="size-4" /></button>
            </li>
          ))}
        </ul>
      ) : null}
      <FormError message={remove.error} />
      {left > 0 ? <FileUpload kind="exit_listing_image" exitListingId={listingId} accept="image/jpeg,image/png,image/webp" multiple hideList max={EXIT_MAX_PHOTOS} label="Add photos" hint="Your own photos of this home. JPG, PNG or WebP." onChange={() => router.refresh()} /> : null}
      {images.length < EXIT_MIN_PHOTOS ? <p className="text-sm text-ink-700">Add {EXIT_MIN_PHOTOS - images.length} more photo{EXIT_MIN_PHOTOS - images.length === 1 ? "" : "s"} before you ask for approval. Start with the main room.</p> : null}
    </div>
  );
}

/* ------------------------------ Ask for approval ------------------------------ */

export function ApprovalRequest({ listingId, viaTenancy, ready, resend }: { listingId: string; viaTenancy: boolean; ready: boolean; resend: boolean }) {
  const toast = useToast();
  const [v, setV] = useState({ landlordName: "", landlordEmail: "", landlordPhone: "" });
  const ask = useAction(
    () => api<{ emailed: boolean }>(`/api/exit-connect/listings/${listingId}/request-approval`, { body: viaTenancy ? {} : { landlordName: v.landlordName, landlordEmail: v.landlordEmail, landlordPhone: v.landlordPhone || undefined } }),
    { onSuccess: (r) => (r.emailed ? toast.success("Request sent to your landlord") : toast.error("Saved, but the email didn't go out. Try sending it again in a few minutes.")) },
  );
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void ask.run(); }}>
      {viaTenancy ? <p className="text-ink-700">We&apos;ll ask the landlord on your Homebase tenancy.</p> : (
        <>
          <p className="text-sm text-ink-700">We email them a private link that only they receive. You won&apos;t see it, and you can&apos;t approve your own listing.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Landlord's name" required error={ask.fieldErrors.landlordName}>{(f) => <Input {...f} value={v.landlordName} onChange={(e) => setV({ ...v, landlordName: e.target.value })} />}</Field>
            <Field label="Landlord's email" required error={ask.fieldErrors.landlordEmail}>{(f) => <Input {...f} type="email" value={v.landlordEmail} onChange={(e) => setV({ ...v, landlordEmail: e.target.value })} />}</Field>
            <Field label="Landlord's phone (optional)" error={ask.fieldErrors.landlordPhone} hint="Used only to check it isn't your own number.">{(f) => <Input {...f} type="tel" value={v.landlordPhone} onChange={(e) => setV({ ...v, landlordPhone: e.target.value })} />}</Field>
          </div>
        </>
      )}
      <FormError message={ask.error} />
      <Button type="submit" size="lg" loading={ask.pending} disabled={!ready} variant={resend ? "outline" : "primary"}>{resend ? "Send the request again" : "Ask for approval"}</Button>
      {!ready ? <p className="text-sm text-ink-600">Add at least {EXIT_MIN_PHOTOS} photos first.</p> : null}
    </form>
  );
}

/* ------------------------------ Listing controls ------------------------------ */

type Action = "pause" | "resume" | "open" | "renew" | "withdraw" | "release" | "mark_occupied" | "revoke_approval";

/** Shows only the changes this person may make right now. The server enforces the same rules. */
export function ListingControls({ listingId, status, paused, party }: { listingId: string; status: ExitStatus; paused: boolean; party: "owner" | "landlord" }) {
  const toast = useToast();
  const router = useRouter();
  const [note, setNote] = useState("");
  const run = async (action: Action, done: string) => {
    await api(`/api/exit-connect/listings/${listingId}/actions`, { body: { action, note: note.trim() || undefined } });
    toast.success(done);
    setNote("");
    router.refresh();
  };
  const quick = useAction((a: Action, done: string) => run(a, done), { refresh: false });
  const live = ["pending_landlord_approval", "landlord_approved", "active", "reserved"].includes(status);
  const reason = <Field label="Reason (optional)">{(f) => <Textarea {...f} rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>;
  const B = ({ a, label, done, variant = "outline" }: { a: Action; label: string; done: string; variant?: "outline" | "primary" }) => <Button variant={variant} disabled={quick.pending} onClick={() => void quick.run(a, done)}>{label}</Button>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {status === "landlord_approved" ? B({ a: "open", label: "Open for inspections", done: "Open for inspections", variant: "primary" }) : null}
        {status === "expired" ? B({ a: "renew", label: "Renew listing", done: "Listing renewed", variant: "primary" }) : null}
        {party === "landlord" && ["landlord_approved", "active", "reserved"].includes(status) ? (
          <ConfirmDialog trigger={<Button variant={status === "reserved" ? "primary" : "outline"}>Mark as taken</Button>} title="Mark this home as taken?" description="The listing closes for good, and everyone waiting is told." confirmLabel="Mark as taken" onConfirm={() => run("mark_occupied", "Marked as taken")} />
        ) : null}
        {party === "landlord" && status === "reserved" ? <ConfirmDialog trigger={<Button variant="outline">End the reservation</Button>} title="End this reservation?" description="The person you chose is told, and the home opens up again." confirmLabel="End reservation" onConfirm={() => run("release", "Reservation ended")}>{reason}</ConfirmDialog> : null}
        {live ? (paused ? B({ a: "resume", label: "Show listing again", done: "Listing is live again" }) : B({ a: "pause", label: "Pause listing", done: "Listing paused" })) : null}
        {party === "landlord" && ["landlord_approved", "active", "reserved"].includes(status) ? <ConfirmDialog tone="danger" trigger={<Button variant="ghost" className="text-rose-700">Take back approval</Button>} title="Take back your approval?" description="The listing disappears, and any visits are cancelled." confirmLabel="Take back approval" onConfirm={() => run("revoke_approval", "Approval withdrawn")}>{reason}</ConfirmDialog> : null}
        {party === "owner" && !["reserved", "occupied", "withdrawn"].includes(status) ? <ConfirmDialog tone="danger" trigger={<Button variant="ghost" className="text-rose-700">Withdraw listing</Button>} title="Withdraw this listing?" description="It closes for good and any visits are cancelled. To hide it for a while, pause it instead." confirmLabel="Withdraw listing" onConfirm={() => run("withdraw", "Listing withdrawn")} /> : null}
      </div>
      <FormError message={quick.error} />
    </div>
  );
}

/* ---------------------------------- Enquiries ---------------------------------- */

export function EnquiryActions({ id, name, party, status, interested, active, listingStatus }: { id: string; name: string; party: "owner" | "landlord"; status: ExitEnquiryStatus; interested: boolean; active: boolean; listingStatus: ExitStatus }) {
  const router = useRouter();
  const toast = useToast();
  const [note, setNote] = useState("");
  const act = async (action: "shortlist" | "approve" | "decline", done: string) => {
    await api(`/api/exit-connect/enquiries/${id}`, { method: "PATCH", body: { action, note: note.trim() || undefined } });
    toast.success(done);
    setNote("");
    router.refresh();
  };
  const shortlist = useAction(() => act("shortlist", `${name} recommended to your landlord`), { refresh: false });
  const chat = useAction(() => api<{ conversationId: string }>(`/api/exit-connect/enquiries/${id}/conversation`, { method: "POST" }), { refresh: false, onSuccess: (r) => router.push(`/landlord/messages/${r.conversationId}`) });
  const open = active && (status === "new" || status === "shortlisted");
  const noteField = <Field label={`Message to ${name} (optional)`}>{(f) => <Textarea {...f} rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {party === "landlord" ? <Button size="sm" variant="outline" loading={chat.pending} onClick={() => void chat.run()}>Message</Button> : null}
      {party === "owner" && interested && active && status === "new" ? <Button size="sm" variant="outline" loading={shortlist.pending} onClick={() => void shortlist.run()}>Recommend to landlord</Button> : null}
      {party === "landlord" && open && ["landlord_approved", "active"].includes(listingStatus) ? (
        <ConfirmDialog trigger={<Button size="sm">Choose {name}</Button>} title={`Choose ${name} as the next tenant?`} description="The home is marked as reserved and other visits are cancelled. Agree the tenancy and payment with them directly." confirmLabel={`Choose ${name}`} onConfirm={() => act("approve", `${name} is your chosen tenant`)}>{noteField}</ConfirmDialog>
      ) : null}
      {open ? <ConfirmDialog trigger={<Button size="sm" variant="ghost">Decline</Button>} title={`Decline ${name}?`} description="They're told they weren't selected." confirmLabel="Decline" onConfirm={() => act("decline", "Declined")}>{noteField}</ConfirmDialog> : null}
      <FormError message={shortlist.error ?? chat.error} />
    </div>
  );
}

/* --------------------------------- Inspections --------------------------------- */

export function InspectionActions({ id, status, past, party, now }: { id: string; status: ExitInspectionStatus; past: boolean; party: "host" | "seeker"; now: number }) {
  const router = useRouter();
  const toast = useToast();
  const [reason, setReason] = useState("");
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<VisitTime>({ date: "", time: "" });
  const send = async (body: Record<string, unknown>, done: string) => {
    await api(`/api/exit-connect/inspections/${id}`, { method: "PATCH", body });
    toast.success(done);
    setOpen(false);
    router.refresh();
  };
  const quick = useAction((body: Record<string, unknown>, done: string) => send(body, done), { refresh: false });
  const why = <Field label="Reason (optional)">{(f) => <Textarea {...f} rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>;
  const live = status === "requested" || status === "reschedule_proposed" || status === "confirmed";
  if (!live) return null;
  const canConfirm = !past && ((party === "host" && status === "requested") || (party === "seeker" && status === "reschedule_proposed"));
  return (
    <div className="flex flex-wrap items-center gap-2">
      {canConfirm ? <Button size="sm" loading={quick.pending} onClick={() => void quick.run({ action: "confirm" }, "Inspection confirmed")}>{party === "host" ? "Confirm" : "Accept this time"}</Button> : null}
      {party === "host" && status === "confirmed" && past ? (
        <>
          <Button size="sm" loading={quick.pending} onClick={() => void quick.run({ action: "complete" }, "Marked as completed")}>They visited</Button>
          <Button size="sm" variant="outline" disabled={quick.pending} onClick={() => void quick.run({ action: "no_show" }, "Marked as missed")}>They didn&apos;t come</Button>
        </>
      ) : null}
      {party === "host" ? (
        <Dialog open={open} onOpenChange={setOpen} size="sm" title="Suggest another time" trigger={<Button size="sm" variant="outline">Suggest another time</Button>}>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void quick.run({ action: "propose", startsAt: visitInstant(at) }, "New time sent"); }}>
            <VisitTimePicker windows={[]} value={at} onChange={setAt} now={now} />
            <FormError message={quick.error} />
            <Button type="submit" className="w-full" loading={quick.pending}>Send this time</Button>
          </form>
        </Dialog>
      ) : null}
      {party === "host" && status === "requested" ? <ConfirmDialog trigger={<Button size="sm" variant="ghost">Decline</Button>} title="Decline this visit?" confirmLabel="Decline" onConfirm={() => send({ action: "decline", reason: reason.trim() || undefined }, "Visit declined")}>{why}</ConfirmDialog> : null}
      {party === "seeker" || status !== "requested" ? <ConfirmDialog trigger={<Button size="sm" variant="ghost">Cancel visit</Button>} title="Cancel this visit?" confirmLabel="Cancel visit" tone="danger" onConfirm={() => send({ action: "cancel", reason: reason.trim() || undefined }, "Visit cancelled")}>{why}</ConfirmDialog> : null}
      {!open ? <FormError message={quick.error} /> : null}
    </div>
  );
}

/* ------------------------------- Proof documents ------------------------------- */

export function ProofUpload({ listingId, type, label }: { listingId: string; type: "tenancy" | "ownership"; label: string }) {
  const [open, setOpen] = useState(false);
  const [docs, setDocs] = useState<UploadedFile[]>([]);
  const [busy, setBusy] = useState(false);
  const send = useAction(() => api("/api/verification", { body: { type, exitListingId: listingId, documentAssetIds: docs.map((d) => d.id) } }), { success: "Sent for review. We'll let you know.", onSuccess: () => setOpen(false) });
  return (
    <Dialog open={open} onOpenChange={setOpen} title={label} description={type === "tenancy" ? "Your tenancy agreement or a rent receipt showing your name and this address." : "Certificate of occupancy, deed of assignment, or governor's consent for this property."} trigger={<Button size="sm" variant="outline">{label}</Button>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void send.run(); }}>
        <FileUpload kind="verification_document" multiple max={6} label="Attach documents" hint="PDF or photo, up to 4 MB each" onChange={setDocs} onBusyChange={setBusy} />
        <p className="text-sm text-ink-600">Only you and Homebase reviewers can open these. They&apos;re never shown on the listing.</p>
        <FormError message={send.error} />
        <Button type="submit" className="w-full" loading={send.pending} disabled={busy || !docs.length}>Send for review</Button>
      </form>
    </Dialog>
  );
}
