"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox, Field, FormError, Select, Textarea } from "@/components/ui/form";
import { api, useAction } from "@/lib/api-client";

/** The landlord's decision. Every statement has to be ticked by hand; nothing is pre-selected. */
export function ApprovalDecision({ approvalId, listingId, token, tenantName }: { approvalId: string; listingId: string; token?: string; tenantName: string }) {
  const router = useRouter();
  const first = tenantName.split(" ")[0]!;
  const [ok, setOk] = useState({ confirmsProperty: false, confirmsTenant: false, confirmsTerms: false });
  const [capacity, setCapacity] = useState("");
  const [note, setNote] = useState("");
  const [why, setWhy] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const approve = useAction(() => api(`/api/exit-connect/approvals/${approvalId}/approve`, { body: { token, capacity: capacity || undefined, note: note.trim() || undefined, ...ok } }), { success: "Approved. You'll choose the next tenant.", onSuccess: () => router.push(`/landlord/exit-connect/${listingId}`) });
  const reject = useAction(() => api(`/api/exit-connect/approvals/${approvalId}/reject`, { body: { token, note: why } }), { success: "Declined. The listing has been taken down.", onSuccess: () => { setRejecting(false); router.push("/landlord/exit-connect"); } });
  const all = ok.confirmsProperty && ok.confirmsTenant && ok.confirmsTerms && capacity;
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void approve.run(); }}>
      <Checkbox checked={ok.confirmsProperty} onChange={(e) => setOk({ ...ok, confirmsProperty: e.target.checked })} label="This is my property, or I manage it for the owner" />
      <Checkbox checked={ok.confirmsTenant} onChange={(e) => setOk({ ...ok, confirmsTenant: e.target.checked })} label={`${tenantName} is my tenant here`} />
      <Checkbox checked={ok.confirmsTerms} onChange={(e) => setOk({ ...ok, confirmsTerms: e.target.checked })} label="The rent, charges and dates shown are right" />
      <Field label="You are" required error={approve.fieldErrors.capacity}>{(f) => <Select {...f} value={capacity} onChange={(e) => setCapacity(e.target.value)}><option value="">Choose one</option><option value="owner">The owner</option><option value="authorised_manager">A manager authorised by the owner</option></Select>}</Field>
      <Field label={`Note to ${first} (optional)`}>{(f) => <Textarea {...f} rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      <FormError message={approve.error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="lg" loading={approve.pending} disabled={!all}>Approve listing</Button>
        <Dialog open={rejecting} onOpenChange={setRejecting} size="sm" title="Decline this listing?" description="It comes down straight away." trigger={<Button type="button" size="lg" variant="outline">Decline</Button>}>
          <div className="space-y-4">
            <Field label={`Tell ${first} why`} required error={reject.fieldErrors.note}>{(f) => <Textarea {...f} rows={3} maxLength={1000} value={why} onChange={(e) => setWhy(e.target.value)} />}</Field>
            <FormError message={reject.error} />
            <Button variant="danger" className="w-full" loading={reject.pending} disabled={why.trim().length < 3} onClick={() => void reject.run()}>Decline listing</Button>
          </div>
        </Dialog>
      </div>
      <p className="text-sm text-ink-600">Approving doesn&apos;t let {first} collect rent for you or pick the next tenant. You can take approval back at any time.</p>
    </form>
  );
}
