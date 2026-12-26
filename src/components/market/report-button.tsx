"use client";

import { Flag } from "lucide-react";
import { useState } from "react";
import { api } from "@/lib/api-client";
import { REPORT_REASON_LABELS } from "@/lib/marketplace";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormError } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";

type Target = "listing" | "user" | "message" | "roommate_profile" | "room_share" | "viewing" | "exit_listing";

const REASONS_FOR: Record<Target, string[]> = {
  listing: ["scam", "misleading_price", "undisclosed_fees", "already_let", "duplicate", "impersonation", "unauthorised_subletting", "discrimination", "inappropriate", "other"],
  room_share: ["scam", "unauthorised_subletting", "misleading_price", "already_let", "discrimination", "inappropriate", "other"],
  roommate_profile: ["scam", "impersonation", "harassment", "inappropriate", "discrimination", "spam", "other"],
  user: ["scam", "impersonation", "harassment", "spam", "discrimination", "inappropriate", "other"],
  message: ["scam", "harassment", "spam", "discrimination", "inappropriate", "other"],
  viewing: ["inspection_dispute", "scam", "harassment", "other"],
  exit_listing: ["scam", "impersonation", "misleading_price", "undisclosed_fees", "already_let", "unauthorised_subletting", "duplicate", "discrimination", "inappropriate", "other"],
};

export function ReportButton({ targetType, targetId, label = "Report", className, signedIn = true }: { targetType: Target; targetId: string; label?: string; className?: string; signedIn?: boolean }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const trigger = (
    <button type="button" className={cn("inline-flex items-center gap-1.5 text-sm font-semibold text-ink-500 hover:text-rose-700", className)}>
      <Flag className="size-4" aria-hidden /> {label}
    </button>
  );
  if (!signedIn) {
    return (
      <a href="/login" className={cn("inline-flex items-center gap-1.5 text-sm font-semibold text-ink-500 hover:text-rose-700", className)}>
        <Flag className="size-4" aria-hidden /> {label}
      </a>
    );
  }
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); setError(null); }} trigger={trigger} title="Report a concern" description="Reports go to the Homebase safety team. The person you report isn't told who reported them." size="sm">
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!reason) return setError("Choose a reason");
          setBusy(true);
          setError(null);
          try {
            await api("/api/reports", { body: { targetType, targetId, reason, details: details.trim() || undefined } });
            toast.success("Thanks — our team will review this.");
            setOpen(false);
            setReason("");
            setDetails("");
          } catch (err) {
            setError(err instanceof Error ? err.message : "Couldn't send report");
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-ink-800">What&apos;s wrong?</legend>
          {REASONS_FOR[targetType].map((r) => (
            <label key={r} className="flex items-center gap-2 rounded-xl border border-cream-300 px-3 py-2 text-sm has-[:checked]:border-emerald-600 has-[:checked]:bg-emerald-50">
              <input type="radio" name="reason" value={r} checked={reason === r} onChange={() => setReason(r)} className="accent-emerald-700" />
              {REPORT_REASON_LABELS[r]}
            </label>
          ))}
        </fieldset>
        <label className="block text-sm font-medium text-ink-800">
          Details (optional)
          <textarea value={details} onChange={(e) => setDetails(e.target.value)} maxLength={2000} rows={3} className="mt-1 block w-full rounded-xl border border-cream-300 p-3 text-sm" placeholder="Anything that helps us look into it" />
        </label>
        <FormError message={error} />
        <Button type="submit" variant="danger" loading={busy} className="w-full">Send report</Button>
      </form>
    </Dialog>
  );
}
