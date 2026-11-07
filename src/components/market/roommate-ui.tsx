"use client";

import { Ban, Heart, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { FormError } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";

export const LIFESTYLE_LABELS: Record<string, Record<string, string>> = {
  smoking: { never: "Non-smoker", outside_only: "Smokes outside only", yes: "Smoker" },
  pets: { no_pets: "No pets", okay_with_pets: "Fine with pets", have_pets: "Has pets" },
  sleep: { early: "Early sleeper", flexible: "Flexible hours", late: "Night owl" },
  guests: { rarely: "Guests rarely", sometimes: "Guests sometimes", often: "Guests often" },
  noise: { quiet: "Quiet home", moderate: "Moderate noise", lively: "Lively home" },
  cooking: { rarely: "Cooks rarely", sometimes: "Cooks sometimes", daily: "Cooks daily" },
};

export function ScoreRing({ score, className }: { score: number; className?: string }) {
  const tone = score >= 75 ? "text-emerald-700" : score >= 50 ? "text-sky-700" : "text-amber-700";
  return (
    <span className={cn("inline-flex flex-col items-center justify-center rounded-2xl bg-cream-100 px-3 py-2", className)}>
      <span className={cn("tabular text-2xl font-extrabold leading-none", tone)}>{score}%</span>
      <span className="text-[10px] font-semibold uppercase tracking-wide text-ink-500">match</span>
    </span>
  );
}

export function LikeButton({ userId, initial }: { userId: string; initial: boolean }) {
  const [liked, setLiked] = useState(initial);
  const toast = useToast();
  return (
    <button
      type="button"
      aria-pressed={liked}
      aria-label={liked ? "Remove from favourites" : "Add to favourites"}
      className="grid size-10 place-items-center rounded-full border border-cream-300 bg-white hover:bg-cream-50"
      onClick={async () => {
        const next = !liked;
        setLiked(next);
        try {
          await api("/api/roommates/like", { body: { toUserId: userId, like: next } });
        } catch (e) {
          setLiked(!next);
          toast.error(e instanceof Error ? e.message : "Couldn't update");
        }
      }}
    >
      <Heart className={cn("size-4", liked ? "fill-rose-700 text-rose-700" : "text-ink-600")} aria-hidden />
    </button>
  );
}

export function ConnectButton({ userId, name, request }: { userId: string; name: string; request: { status: string; outgoing: boolean } | null }) {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState(request);
  const router = useRouter();
  if (state?.status === "accepted") return <Button variant="secondary" size="sm" onClick={() => router.push("/tenant/roommates")}>Connected — open chat</Button>;
  if (state?.status === "pending") return <span className="text-sm font-semibold text-ink-500">{state.outgoing ? "Request sent" : "They asked to connect — see your requests"}</span>;
  return (
    <Dialog open={open} onOpenChange={setOpen} title={`Connect with ${name}`} description="If they accept, a private chat opens. Your contact details are never shared." size="sm" trigger={<Button size="sm"><UserPlus className="size-4" aria-hidden /> Connect</Button>}>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            const r = await api<{ status: string; conversationId?: string }>("/api/roommates/connect", { body: { toUserId: userId, message: msg.trim() || undefined } });
            if (r.conversationId) router.push(`/tenant/messages/${r.conversationId}`);
            setState({ status: r.status, outgoing: true });
            setOpen(false);
          } catch (err) {
            setError(err instanceof Error ? err.message : "Couldn't send");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="block text-sm font-medium text-ink-800">
          Short message (optional)
          <textarea value={msg} onChange={(e) => setMsg(e.target.value)} rows={3} maxLength={500} className="mt-1 block w-full rounded-xl border border-cream-300 p-3 text-sm" placeholder="Hi! I'm also looking around Yaba from January…" />
        </label>
        <FormError message={error} />
        <Button type="submit" loading={busy} className="w-full">Send request</Button>
      </form>
    </Dialog>
  );
}

export function BlockButton({ userId, name, blocked = false, onDone }: { userId: string; name: string; blocked?: boolean; onDone?: () => void }) {
  const toast = useToast();
  const router = useRouter();
  if (blocked) {
    return (
      <Button
        size="sm"
        variant="outline"
        onClick={async () => {
          try {
            await api("/api/blocks", { body: { userId, block: false } });
            toast.success(`Unblocked ${name}`);
            if (onDone) onDone();
            else router.refresh();
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "Couldn't unblock");
          }
        }}
      >
        Unblock
      </Button>
    );
  }
  return (
    <ConfirmDialog
      trigger={<button type="button" className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-500 hover:text-rose-700"><Ban className="size-4" aria-hidden /> Block</button>}
      title={`Block ${name}?`}
      description="They won't be able to message you, see your roommate profile or send requests. They aren't told you blocked them."
      confirmLabel="Block"
      tone="danger"
      onConfirm={async () => {
        await api("/api/blocks", { body: { userId, block: true } });
        toast.success(`Blocked ${name}`);
        if (onDone) onDone();
        else router.refresh();
      }}
    />
  );
}

/** Accept / decline / cancel a roommate request. */
export function RequestActions({ id, incoming }: { id: string; incoming: boolean }) {
  const [busy, setBusy] = useState<string | null>(null);
  const router = useRouter();
  const toast = useToast();
  async function act(action: "accept" | "decline" | "cancel") {
    setBusy(action);
    try {
      const r = await api<{ conversationId?: string | null }>(`/api/roommates/requests/${id}`, { body: { action } });
      if (r.conversationId) router.push(`/tenant/messages/${r.conversationId}`);
      else router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't update");
    } finally {
      setBusy(null);
    }
  }
  return incoming ? (
    <div className="flex gap-2">
      <Button size="sm" loading={busy === "accept"} onClick={() => act("accept")}>Accept</Button>
      <Button size="sm" variant="outline" loading={busy === "decline"} onClick={() => act("decline")}>Decline</Button>
    </div>
  ) : (
    <Button size="sm" variant="ghost" loading={busy === "cancel"} onClick={() => act("cancel")}>Cancel request</Button>
  );
}
