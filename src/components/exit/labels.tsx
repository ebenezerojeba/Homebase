import { BadgeCheck, CircleDashed, CircleSlash, KeyRound, UserRoundCheck } from "lucide-react";
import { cn } from "@/lib/cn";
import { todayInBusinessTz } from "@/lib/dates";
import { APPROVAL_LABELS, EXIT_ENQUIRY_LABELS, EXIT_INSPECTION_LABELS, EXIT_STATUS_LABELS, daysUntil, vacancyLabel, type ApprovalLevel, type ExitEnquiryStatus, type ExitInspectionStatus, type ExitStatus } from "@/lib/exit-connect";

const tag = "inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-bold";

/** Yellow means "not empty yet". Homes that are free today get a plain white tag. */
export function VacancyTag({ availableFrom, className }: { availableFrom: string | Date; className?: string }) {
  const today = todayInBusinessTz();
  const upcoming = daysUntil(availableFrom, today) > 0;
  return <span className={cn(tag, upcoming ? "bg-danfo-500 text-ink-900" : "bg-white text-ink-900 ring-1 ring-ink-900/10", className)}>{vacancyLabel(availableFrom, today)}</span>;
}

const APPROVAL_STYLE: Record<ApprovalLevel, { cls: string; Icon: typeof BadgeCheck }> = {
  none: { cls: "bg-cream-200 text-ink-700", Icon: CircleDashed },
  pending: { cls: "bg-amber-50 text-amber-700 ring-1 ring-amber-700/25", Icon: CircleDashed },
  unconfirmed: { cls: "bg-amber-50 text-amber-700 ring-1 ring-amber-700/25", Icon: KeyRound },
  confirmed: { cls: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-700/25", Icon: BadgeCheck },
  declined: { cls: "bg-rose-50 text-rose-700", Icon: CircleSlash },
};

/** Landlord approval only. Never says anything about identity or ownership. */
export function ApprovalBadge({ level, className }: { level: ApprovalLevel; className?: string }) {
  const { cls, Icon } = APPROVAL_STYLE[level];
  return <span className={cn(tag, cls, className)}><Icon className="size-3.5" aria-hidden /> {APPROVAL_LABELS[level].label}</span>;
}

/** The landlord's ID was checked. This isn't a check of the property. */
export function LandlordIdBadge({ className }: { className?: string }) {
  return <span className={cn(tag, "bg-sky-50 text-sky-700 ring-1 ring-sky-700/20", className)}><UserRoundCheck className="size-3.5" aria-hidden /> Landlord ID verified</span>;
}

const STATUS_STYLE: Record<ExitStatus, string> = {
  draft: "bg-cream-200 text-ink-700",
  pending_landlord_approval: "bg-amber-50 text-amber-700",
  landlord_approved: "bg-emerald-50 text-emerald-800",
  landlord_rejected: "bg-rose-50 text-rose-700",
  active: "bg-emerald-50 text-emerald-800",
  reserved: "bg-sky-50 text-sky-700",
  occupied: "bg-ink-900 text-white",
  withdrawn: "bg-cream-200 text-ink-600",
  expired: "bg-cream-200 text-ink-600",
};
export function ExitStatusBadge({ status, paused, className }: { status: ExitStatus; paused?: boolean; className?: string }) {
  return <span className={cn(tag, paused ? "bg-cream-200 text-ink-700" : STATUS_STYLE[status], className)}>{paused ? "Paused" : EXIT_STATUS_LABELS[status]}</span>;
}

const ENQUIRY_STYLE: Record<ExitEnquiryStatus, string> = { new: "bg-amber-50 text-amber-700", shortlisted: "bg-sky-50 text-sky-700", approved: "bg-emerald-50 text-emerald-800", declined: "bg-cream-200 text-ink-600", withdrawn: "bg-cream-200 text-ink-600", closed: "bg-cream-200 text-ink-600" };
export function EnquiryBadge({ status }: { status: ExitEnquiryStatus }) {
  return <span className={cn(tag, ENQUIRY_STYLE[status])}>{EXIT_ENQUIRY_LABELS[status]}</span>;
}

const VISIT_STYLE: Record<ExitInspectionStatus, string> = { requested: "bg-amber-50 text-amber-700", reschedule_proposed: "bg-amber-50 text-amber-700", confirmed: "bg-emerald-50 text-emerald-800", declined: "bg-rose-50 text-rose-700", cancelled: "bg-cream-200 text-ink-600", completed: "bg-ink-900 text-white", no_show: "bg-cream-200 text-ink-600" };
export function InspectionBadge({ status }: { status: ExitInspectionStatus }) {
  return <span className={cn(tag, VISIT_STYLE[status])}>{EXIT_INSPECTION_LABELS[status]}</span>;
}
