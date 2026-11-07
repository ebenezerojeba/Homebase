"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiError, api } from "@/lib/api-client";
import { NIGERIAN_STATES } from "@/lib/nigeria";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FileUpload } from "@/components/ui/file-upload";
import { FormError } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";

const ctl = "mt-1 h-11 w-full rounded-xl border border-cream-300 bg-white px-3 text-sm font-normal text-ink-900";
const lbl = "block text-sm font-medium text-ink-800";

export interface RoomFormValues {
  title: string;
  description: string;
  roomType: string;
  contributionNaira: string;
  contributionPeriod: string;
  state: string;
  city: string;
  lga: string;
  neighbourhood: string;
  commuteZoneId: string;
  institutionId: string;
  sharedFacilities: string;
  houseRules: string;
  availableFrom: string;
  preferences: string;
  authorisation: string;
}

export function RoomShareForm({ id, initial, zones, institutions }: { id?: string; initial?: RoomFormValues; zones: { id: string; name: string }[]; institutions: { id: string; name: string }[] }) {
  const [v, setV] = useState<RoomFormValues>(
    initial ?? { title: "", description: "", roomType: "private_room", contributionNaira: "", contributionPeriod: "monthly", state: "Lagos", city: "", lga: "", neighbourhood: "", commuteZoneId: "", institutionId: "", sharedFacilities: "", houseRules: "", availableFrom: "", preferences: "", authorisation: "" },
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string[]>>({});
  const router = useRouter();
  const toast = useToast();
  const set = (k: keyof RoomFormValues, val: string) => setV({ ...v, [k]: val });
  const list = (s: string) => s.split(",").map((x) => x.trim()).filter((x) => x.length >= 2);
  const err = (k: string) => (fields[k]?.[0] ? <span className="mt-1 block text-xs font-medium text-rose-700">{fields[k]![0]}</span> : null);

  return (
    <form
      className="space-y-5"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        setFields({});
        const body = {
          title: v.title,
          description: v.description,
          roomType: v.roomType,
          contributionNaira: Number(v.contributionNaira.replace(/[^0-9]/g, "")) || 0,
          contributionPeriod: v.contributionPeriod,
          address: { state: v.state, city: v.city, lga: v.lga, neighbourhood: v.neighbourhood },
          commuteZoneId: v.commuteZoneId || null,
          institutionId: v.institutionId || null,
          sharedFacilities: list(v.sharedFacilities),
          houseRules: list(v.houseRules),
          availableFrom: v.availableFrom,
          preferences: v.preferences.trim() || undefined,
          authorisation: v.authorisation || undefined,
        };
        try {
          if (id) {
            await api(`/api/rooms/${id}`, { method: "PUT", body });
            toast.success("Room updated");
            router.push("/tenant/rooms");
          } else {
            const r = await api<{ roomShareId: string }>("/api/rooms", { body });
            toast.success("Room saved. Add photos to publish it.");
            router.push(`/tenant/rooms?added=${r.roomShareId}`);
          }
          router.refresh();
        } catch (e2) {
          if (e2 instanceof ApiError && e2.details) setFields(e2.details);
          setError(e2 instanceof Error ? e2.message : "Couldn't save");
        } finally {
          setBusy(false);
        }
      }}
    >
      <section className="space-y-4 rounded-2xl border border-cream-300 bg-white p-5">
        <label className={lbl}>Title<input value={v.title} onChange={(e) => set("title", e.target.value)} maxLength={120} required placeholder="Private room in a 3-bed flat, Yaba" className={ctl} />{err("title")}</label>
        <label className={lbl}>Description<textarea value={v.description} onChange={(e) => set("description", e.target.value)} rows={5} maxLength={3000} required className="mt-1 block w-full rounded-xl border border-cream-300 p-3 text-sm font-normal" placeholder="The room, the flat, who lives there, what's included" />{err("description")}</label>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className={lbl}>Room type
            <select value={v.roomType} onChange={(e) => set("roomType", e.target.value)} className={ctl}>
              <option value="private_room">Private room</option>
              <option value="ensuite_room">Ensuite room</option>
              <option value="shared_room">Shared room</option>
            </select>
          </label>
          <label className={lbl}>Your share of rent (₦)<input inputMode="numeric" value={v.contributionNaira} onChange={(e) => set("contributionNaira", e.target.value)} required className={ctl} />{err("contributionNaira")}</label>
          <label className={lbl}>Per
            <select value={v.contributionPeriod} onChange={(e) => set("contributionPeriod", e.target.value)} className={ctl}>
              <option value="monthly">Month</option>
              <option value="annual">Year</option>
            </select>
          </label>
        </div>
        <label className={lbl}>Available from<input type="date" value={v.availableFrom} onChange={(e) => set("availableFrom", e.target.value)} required className={ctl} />{err("availableFrom")}</label>
      </section>
      <section className="grid gap-4 rounded-2xl border border-cream-300 bg-white p-5 sm:grid-cols-2">
        <label className={lbl}>State
          <select value={v.state} onChange={(e) => set("state", e.target.value)} className={ctl}>{NIGERIAN_STATES.map((s) => <option key={s}>{s}</option>)}</select>
        </label>
        <label className={lbl}>City<input value={v.city} onChange={(e) => set("city", e.target.value)} required className={ctl} /></label>
        <label className={lbl}>LGA<input value={v.lga} onChange={(e) => set("lga", e.target.value)} required className={ctl} /></label>
        <label className={lbl}>Neighbourhood<input value={v.neighbourhood} onChange={(e) => set("neighbourhood", e.target.value)} required className={ctl} /></label>
        <label className={lbl}>Commute area (optional)
          <select value={v.commuteZoneId} onChange={(e) => set("commuteZoneId", e.target.value)} className={ctl}><option value="">Not set</option>{zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</select>
        </label>
        <label className={lbl}>Near campus (optional)
          <select value={v.institutionId} onChange={(e) => set("institutionId", e.target.value)} className={ctl}><option value="">None</option>{institutions.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select>
        </label>
        <p className="text-xs text-ink-500 sm:col-span-2">Don&apos;t include your street address. Share it in chat only once you&apos;re comfortable.</p>
      </section>
      <section className="space-y-4 rounded-2xl border border-cream-300 bg-white p-5">
        <label className={lbl}>Shared facilities<input value={v.sharedFacilities} onChange={(e) => set("sharedFacilities", e.target.value)} placeholder="Kitchen, living room, generator" className={ctl} /><span className="mt-1 block text-xs font-normal text-ink-500">Separate with commas</span></label>
        <label className={lbl}>House rules<input value={v.houseRules} onChange={(e) => set("houseRules", e.target.value)} placeholder="No smoking indoors, quiet after 11pm" className={ctl} /></label>
        <label className={lbl}>Who you&apos;re looking for (optional)<textarea value={v.preferences} onChange={(e) => set("preferences", e.target.value)} rows={2} maxLength={600} className="mt-1 block w-full rounded-xl border border-cream-300 p-3 text-sm font-normal" placeholder="Lifestyle and habits only — e.g. tidy, works days. Preferences based on ethnicity, religion or tribe aren't allowed." /></label>
      </section>
      <fieldset className="space-y-2 rounded-2xl border border-amber-700/20 bg-amber-50 p-5 text-sm text-ink-800">
        <legend className="px-1 font-bold text-ink-900">Permission to share</legend>
        <p className="text-ink-700">Subletting without permission can get you evicted. Confirm one of these:</p>
        <label className="flex items-start gap-2"><input type="radio" name="auth" checked={v.authorisation === "landlord_authorised"} onChange={() => set("authorisation", "landlord_authorised")} className="mt-1 accent-emerald-700" /> My landlord has agreed to me sharing this home.</label>
        <label className="flex items-start gap-2"><input type="radio" name="auth" checked={v.authorisation === "lease_permits"} onChange={() => set("authorisation", "lease_permits")} className="mt-1 accent-emerald-700" /> My tenancy agreement allows sharing or subletting.</label>
        {err("authorisation")}
      </fieldset>
      <FormError message={error} />
      <Button type="submit" size="lg" loading={busy}>{id ? "Save changes" : "Save and add photos"}</Button>
    </form>
  );
}

export function RoomPhotos({ roomShareId, count }: { roomShareId: string; count: number }) {
  const router = useRouter();
  return (
    <FileUpload
      kind="room_share_image"
      roomShareId={roomShareId}
      accept="image/jpeg,image/png,image/webp"
      multiple
      max={Math.max(0, 12 - count)}
      label="Add photos of the room"
      hint="Real photos only · at least 2 to publish"
      onChange={() => router.refresh()}
    />
  );
}

export function RoomStatusButtons({ id, status, photos }: { id: string; status: string; photos: number }) {
  const [busy, setBusy] = useState<string | null>(null);
  const router = useRouter();
  const toast = useToast();
  async function setStatus(s: string) {
    setBusy(s);
    try {
      await api(`/api/rooms/${id}`, { body: { status: s } });
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't update");
    } finally {
      setBusy(null);
    }
  }
  return (
    <div className="flex flex-wrap gap-2">
      {status !== "published" ? <Button size="sm" disabled={photos < 2} loading={busy === "published"} onClick={() => setStatus("published")}>Publish</Button> : <Button size="sm" variant="outline" loading={busy === "paused"} onClick={() => setStatus("paused")}>Pause</Button>}
      {status !== "filled" ? <Button size="sm" variant="secondary" loading={busy === "filled"} onClick={() => setStatus("filled")}>Mark filled</Button> : null}
      <Button size="sm" variant="ghost" loading={busy === "removed"} onClick={() => setStatus("removed")}>Remove</Button>
    </div>
  );
}

export function RoomApplicationActions({ id, owner }: { id: string; owner: boolean }) {
  const [busy, setBusy] = useState<string | null>(null);
  const router = useRouter();
  const toast = useToast();
  async function act(action: "accept" | "decline" | "withdraw") {
    setBusy(action);
    try {
      const r = await api<{ conversationId?: string | null }>(`/api/room-applications/${id}`, { body: { action } });
      if (r.conversationId) router.push(`/tenant/messages/${r.conversationId}`);
      else router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't update");
    } finally {
      setBusy(null);
    }
  }
  return owner ? (
    <div className="flex gap-2">
      <Button size="sm" loading={busy === "accept"} onClick={() => act("accept")}>Accept & chat</Button>
      <Button size="sm" variant="outline" loading={busy === "decline"} onClick={() => act("decline")}>Decline</Button>
    </div>
  ) : (
    <Button size="sm" variant="ghost" loading={busy === "withdraw"} onClick={() => act("withdraw")}>Withdraw</Button>
  );
}

export function RoomApplyButton({ roomShareId }: { roomShareId: string }) {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  if (done) return <p className="text-sm font-semibold text-emerald-700">Request sent. You&apos;ll be notified when they respond.</p>;
  return (
    <Dialog open={open} onOpenChange={setOpen} title="Ask about this room" description="If they accept, a private chat opens. Your phone number isn't shared." trigger={<Button className="w-full">Ask about this room</Button>}>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await api(`/api/rooms/${roomShareId}/apply`, { body: { message: msg } });
            setDone(true);
            setOpen(false);
          } catch (err) {
            setError(err instanceof Error ? err.message : "Couldn't send");
          } finally {
            setBusy(false);
          }
        }}
      >
        <textarea value={msg} onChange={(e) => setMsg(e.target.value)} rows={4} minLength={20} maxLength={1000} required className="block w-full rounded-xl border border-cream-300 p-3 text-sm" placeholder="Introduce yourself: what you do, your routine, when you'd like to move in." aria-label="Message" />
        <FormError message={error} />
        <Button type="submit" loading={busy} className="w-full">Send</Button>
      </form>
    </Dialog>
  );
}
