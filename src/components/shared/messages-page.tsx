import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/card";
import { BackLink } from "@/components/ui/misc";
import type { Actor } from "@/server/auth/actor";
import { listConversations } from "@/server/services/messaging";
import { Chat } from "./chat";
import { ReportButton } from "@/components/market/report-button";
import { BlockButton } from "@/components/market/roommate-ui";
import { ConversationList } from "./conversations";

export async function MessagesPage({ actor, conversationId }: { actor: Actor; conversationId?: string }) {
  const role = actor.role as "landlord" | "tenant";
  const base = `/${role}/messages`;
  const items = await listConversations(actor);
  const active = conversationId ? items.find((c) => c._id === conversationId) : undefined;
  if (conversationId && !active) notFound();
  return (
    <>
      <PageHeader title="Messages" description="Private conversations. Phone numbers are never shared." />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div className={active ? "hidden min-w-0 lg:block" : "min-w-0"}>
          <ConversationList items={items} base={base} activeId={conversationId} role={role} />
        </div>
        {active ? (
          <div className="min-w-0">
            <BackLink href={base} className="mb-2 lg:hidden">All conversations</BackLink>
            {active.kind !== "tenancy" ? (
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 text-sm ring-1 ring-cream-300">
                <span className="text-ink-600">{active.context}</span>
                {active.otherUserId ? (
                  <span className="flex items-center gap-4">
                    <ReportButton targetType="user" targetId={active.otherUserId} label="Report" />
                    <BlockButton userId={active.otherUserId} name={active.otherPartyName} />
                  </span>
                ) : null}
              </div>
            ) : null}
            <Chat conversationId={active._id} otherName={role === "landlord" && active.tenantName ? `${active.otherPartyName}, ${active.tenantName}` : active.otherPartyName} />
          </div>
        ) : items.length ? (
          <div className="hidden place-items-center rounded-card border border-dashed border-cream-300 text-sm text-ink-500 lg:grid">Choose a conversation</div>
        ) : null}
      </div>
    </>
  );
}
