import { MessageSquare, Users } from "lucide-react";
import Link from "next/link";
import { CreateGroup, GroupActions } from "@/components/market/group-ui";
import { RequestActions, ScoreRing } from "@/components/market/roommate-ui";
import { ButtonLink, buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader, PageHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { formatKobo } from "@/lib/money";
import { requirePageActor } from "@/server/auth/current";
import { getMyRoommateProfile, myConnections, myGroups } from "@/server/services/roommates";

export const metadata = { title: "Roommates" };

export default async function TenantRoommates() {
  const actor = await requirePageActor("tenant");
  const [profile, connections, groups] = await Promise.all([getMyRoommateProfile(actor), myConnections(actor), myGroups(actor)]);
  const incoming = connections.filter((c) => c.status === "pending" && c.incoming);
  const outgoing = connections.filter((c) => c.status === "pending" && !c.incoming);
  const matched = connections.filter((c) => c.status === "accepted");
  const connectionOptions = matched.map((m) => ({ userId: m.otherUserId, name: m.profile?.displayName ?? "Connection" }));

  return (
    <>
      <PageHeader
        title="Roommates"
        description={profile ? (profile.discoverable ? "Your profile is visible to other renters looking for roommates." : "Your profile is hidden. Others can't find you.") : "Create a profile to start matching."}
        actions={<><ButtonLink href="/roommates">Find roommates</ButtonLink><Link href="/roommates/profile" className={buttonClass("outline")}>{profile ? "Edit profile" : "Create profile"}</Link></>}
      />
      {!profile ? (
        <EmptyState icon={<Users className="size-6" />} title="No roommate profile yet" description="Share your budget, areas, move-in date and lifestyle. You decide what's visible." action={<ButtonLink href="/roommates/profile">Create profile</ButtonLink>} />
      ) : (
        <div className="space-y-6">
          <Card>
            <CardHeader title={`Requests for you (${incoming.length})`} />
            <CardBody>
              {incoming.length ? (
                <ul className="divide-y divide-cream-200">
                  {incoming.map((c) => (
                    <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div className="flex items-center gap-3">
                        {c.score != null ? <ScoreRing score={c.score} /> : null}
                        <div>
                          <Link href={c.profile ? `/roommates/${c.profile.id}` : "#"} className="font-semibold text-ink-900 hover:underline">{c.profile?.displayName ?? "Someone"}</Link>
                          {c.message ? <p className="text-sm text-ink-600">“{c.message}”</p> : null}
                        </div>
                      </div>
                      <RequestActions id={c.id} incoming />
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-ink-600">No new requests.</p>}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={`Connections (${matched.length})`} description="You've both agreed to connect. Chat stays inside Homebase." />
            <CardBody>
              {matched.length ? (
                <ul className="divide-y divide-cream-200">
                  {matched.map((c) => (
                    <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div>
                        <Link href={c.profile ? `/roommates/${c.profile.id}` : "#"} className="font-semibold text-ink-900 hover:underline">{c.profile?.displayName ?? "Connection"}</Link>
                        {c.profile?.budget ? <p className="tabular text-sm text-ink-600">{formatKobo(c.profile.budget.minKobo).replace(/\.00$/, "")} – {formatKobo(c.profile.budget.maxKobo).replace(/\.00$/, "")}/mo</p> : null}
                      </div>
                      {c.conversationId ? <Link href={`/tenant/messages/${c.conversationId}`} className={buttonClass("outline", "sm")}><MessageSquare className="size-4" aria-hidden /> Chat</Link> : null}
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-ink-600">No connections yet.</p>}
            </CardBody>
          </Card>
          {outgoing.length ? (
            <Card>
              <CardHeader title="Requests you've sent" />
              <CardBody>
                <ul className="divide-y divide-cream-200">
                  {outgoing.map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-3 py-3">
                      <span className="font-semibold text-ink-900">{c.profile?.displayName ?? "Someone"}</span>
                      <RequestActions id={c.id} incoming={false} />
                    </li>
                  ))}
                </ul>
              </CardBody>
            </Card>
          ) : null}
          <Card>
            <CardHeader title="Housing groups" description="Search together with up to 8 connections: share homes and chat as a group." />
            <CardBody className="space-y-4">
              {groups.map((g) => (
                <div key={g._id.toString()} className="rounded-xl border border-cream-300 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-bold text-ink-900">{g.name}{g.invited ? <span className="ml-2 text-xs font-semibold text-amber-700">Invitation</span> : null}</p>
                      <p className="text-sm text-ink-600">{g.memberIds.map((m) => m.name.split(" ")[0]).join(", ")}</p>
                    </div>
                    {g.conversationId && !g.invited ? <Link href={`/tenant/messages/${g.conversationId}`} className={buttonClass("outline", "sm")}><MessageSquare className="size-4" aria-hidden /> Group chat</Link> : null}
                  </div>
                  {g.savedListingIds.length ? (
                    <ul className="mt-2 space-y-1 text-sm">
                      {g.savedListingIds.map((l) => <li key={l._id.toString()}><Link href={`/homes/${l._id}`} className="text-emerald-700 hover:underline">{l.title}</Link> <span className="text-ink-500">· {l.address?.neighbourhood}</span></li>)}
                    </ul>
                  ) : null}
                  <div className="mt-3"><GroupActions id={g._id.toString()} invited={g.invited} connections={connectionOptions.filter((c) => !g.memberIds.some((m) => m._id.toString() === c.userId))} /></div>
                </div>
              ))}
              <CreateGroup />
            </CardBody>
          </Card>
        </div>
      )}
    </>
  );
}
