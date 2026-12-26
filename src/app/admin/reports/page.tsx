import Link from "next/link";
import { AdminAction } from "@/components/admin/admin-action";
import { StatusBadge } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { Tabs } from "@/components/ui/misc";
import { REPORT_REASON_LABELS } from "@/lib/marketplace";
import { requirePageActor } from "@/server/auth/current";
import { reportQueue } from "@/server/services/trust";
import { forbiddenUnless } from "../permission";

export const metadata = { title: "Reports" };

const TARGET_LINK: Record<string, (id: string) => string | null> = {
  listing: (id) => `/homes/${id}`,
  room_share: (id) => `/rooms/${id}`,
  exit_listing: (id) => `/exit-connect/${id}`,
  roommate_profile: () => null,
  user: () => null,
  message: () => null,
  viewing: () => null,
};

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const actor = await requirePageActor("admin");
  forbiddenUnless(actor, "moderation");
  const { status } = await searchParams;
  const s = status === "investigating" || status === "all" ? status : "open";
  const items = await reportQueue(actor, s);
  return (
    <>
      <PageHeader title="Reports" description="Reports from users about listings, profiles, messages and inspections. Reporters stay anonymous to the reported person." />
      <Tabs active={s} items={[{ key: "open", label: "Open", href: "/admin/reports" }, { key: "investigating", label: "Investigating", href: "/admin/reports?status=investigating" }, { key: "all", label: "All", href: "/admin/reports?status=all" }]} />
      {items.length ? (
        <ul className="mt-4 divide-y divide-cream-200 overflow-hidden rounded-2xl border border-cream-300 bg-white">
          {items.map((r) => {
            const href = TARGET_LINK[r.targetType]?.(r.targetId.toString()) ?? null;
            return (
              <li key={r._id.toString()} className="flex flex-col gap-3 p-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0 text-sm">
                  <p className="font-semibold text-ink-900">{REPORT_REASON_LABELS[r.reason] ?? r.reason} · <span className="font-normal">{r.targetType.replace("_", " ")}</span> <StatusBadge status={r.status} className="ml-1 align-middle" /></p>
                  <p className="text-ink-600">
                    Reported {r.subjectUserId ? <>user <strong>{r.subjectUserId.name}</strong> ({r.subjectUserId.email})</> : "content"} · by {r.reporterId?.name ?? "user"} · {new Date(r.createdAt).toLocaleString("en-NG")}
                  </p>
                  {href ? <Link href={href} target="_blank" className="font-semibold text-emerald-700 hover:underline">Open reported item</Link> : <p className="text-xs text-ink-500">Target id {r.targetId.toString()}</p>}
                  {r.details ? <p className="mt-1 whitespace-pre-line text-ink-800">“{r.details}”</p> : null}
                  {r.resolutionNote ? <p className="mt-1 text-ink-600">Resolution: {r.resolutionNote}</p> : null}
                </div>
                {["open", "investigating"].includes(r.status) ? (
                  <div className="flex shrink-0 flex-wrap gap-2">
                    {r.status === "open" ? <AdminAction url={`/api/admin/reports/${r._id}`} body={{ status: "investigating" }} label="Investigate" /> : null}
                    <AdminAction url={`/api/admin/reports/${r._id}`} body={{ status: "actioned" }} label="Mark actioned" variant="primary" noteLabel="What was done" />
                    <AdminAction url={`/api/admin/reports/${r._id}`} body={{ status: "dismissed" }} label="Dismiss" variant="ghost" noteLabel="Why" />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState title="No reports here" className="mt-4" />
      )}
    </>
  );
}
