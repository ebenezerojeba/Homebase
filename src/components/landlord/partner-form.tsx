"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";

const ctl = "mt-1 h-11 w-full rounded-xl border border-cream-300 bg-white px-3 text-sm font-normal";

export function PartnerForm() {
  const [kind, setKind] = useState("property_manager");
  const [company, setCompany] = useState("");
  const [rc, setRc] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const toast = useToast();
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await api("/api/partners", { body: { kind, company, registrationNumber: rc.trim() || undefined, note: note.trim() || undefined } });
          toast.success("Application sent");
          router.refresh();
        } catch (e2) {
          setError(e2 instanceof Error ? e2.message : "Couldn't apply");
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium text-ink-800">You are
          <select value={kind} onChange={(e) => setKind(e.target.value)} className={ctl}>
            <option value="property_manager">A property management company</option>
            <option value="developer">A property developer</option>
            <option value="estate_owner">An estate owner</option>
          </select>
        </label>
        <label className="block text-sm font-medium text-ink-800">Company or estate name<input value={company} onChange={(e) => setCompany(e.target.value)} required maxLength={120} className={ctl} /></label>
        <label className="block text-sm font-medium text-ink-800">CAC registration number (if registered)<input value={rc} onChange={(e) => setRc(e.target.value)} maxLength={40} className={ctl} /></label>
      </div>
      <label className="block text-sm font-medium text-ink-800">Anything that helps us check (website, properties you manage, your role)
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={1000} className="mt-1 block w-full rounded-xl border border-cream-300 p-3 text-sm font-normal" />
      </label>
      <FormError message={error} />
      <Button type="submit" loading={busy}>Apply to become a partner</Button>
    </form>
  );
}
