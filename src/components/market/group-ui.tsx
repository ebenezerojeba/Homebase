"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

async function post(id: string, body: Record<string, string>) {
  return api(`/api/groups/${id}`, { body });
}

export function CreateGroup() {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const toast = useToast();
  return (
    <form
      className="flex gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim()) return;
        setBusy(true);
        try {
          await api("/api/groups", { body: { name } });
          setName("");
          router.refresh();
        } catch (err) {
          toast.error(err instanceof Error ? err.message : "Couldn't create group");
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="sr-only" htmlFor="group-name">Group name</label>
      <input id="group-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="e.g. Yaba flat hunt" className="h-10 flex-1 rounded-xl border border-cream-300 px-3 text-sm" />
      <Button type="submit" size="md" loading={busy}>Create group</Button>
    </form>
  );
}

export function GroupActions({ id, invited, connections }: { id: string; invited: boolean; connections: { userId: string; name: string }[] }) {
  const [invitee, setInvitee] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const router = useRouter();
  const toast = useToast();
  async function act(key: string, body: Record<string, string>) {
    setBusy(key);
    try {
      await post(id, body);
      toast.success(key === "invite" ? "Invitation sent" : "Done");
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't update");
    } finally {
      setBusy(null);
    }
  }
  if (invited) {
    return (
      <div className="flex gap-2">
        <Button size="sm" loading={busy === "accept"} onClick={() => act("accept", { action: "accept" })}>Join group</Button>
        <Button size="sm" variant="outline" loading={busy === "decline"} onClick={() => act("decline", { action: "decline" })}>Decline</Button>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {connections.length ? (
        <>
          <label className="sr-only" htmlFor={`inv-${id}`}>Invite a connection</label>
          <select id={`inv-${id}`} value={invitee} onChange={(e) => setInvitee(e.target.value)} className="h-9 rounded-xl border border-cream-300 bg-white px-2 text-sm">
            <option value="">Invite a connection…</option>
            {connections.map((c) => <option key={c.userId} value={c.userId}>{c.name}</option>)}
          </select>
          <Button size="sm" variant="outline" disabled={!invitee} loading={busy === "invite"} onClick={() => act("invite", { action: "invite", userId: invitee })}>Invite</Button>
        </>
      ) : null}
      <Button size="sm" variant="ghost" loading={busy === "leave"} onClick={() => act("leave", { action: "leave" })}>Leave</Button>
    </div>
  );
}
