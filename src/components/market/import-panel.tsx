"use client";

import { CheckCircle2, Download, FileSpreadsheet, XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";

interface PreviewRow {
  row: number;
  title: string;
  location: string;
  rent: string;
  landlord: string | null;
  ok: boolean;
  errors: string[];
  warnings: string[];
}
interface Preview {
  total: number;
  valid: number;
  invalid: number;
  rows: PreviewRow[];
}

async function send(file: File, mode: "preview" | "commit") {
  const fd = new FormData();
  fd.append("file", file);
  fd.append("mode", mode);
  const res = await fetch("/api/listings/import", { method: "POST", body: fd });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error?.message ?? "Import failed");
  return body;
}

/**
 * Two-step import: check the file (every row validated, nothing saved), then import the valid rows as drafts.
 */
export function ImportPanel({ showLandlordColumn }: { showLandlordColumn: boolean }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ created: number; skipped: number } | null>(null);
  const toast = useToast();
  const router = useRouter();

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- file download from an API route */}
        <a href="/api/listings/import/template" className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-700 hover:underline"><Download className="size-4" aria-hidden /> Download the CSV template</a>
        <span className="text-xs text-ink-500">CSV or Excel (.xlsx), first sheet, up to 500 rows and 2 MB.</span>
      </div>
      <label className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-cream-300 bg-white p-6 text-center hover:border-emerald-600">
        <FileSpreadsheet className="size-8 text-ink-400" aria-hidden />
        <span className="text-sm font-semibold text-ink-900">{file ? file.name : "Choose a spreadsheet"}</span>
        <input
          type="file"
          accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            setPreview(null);
            setDone(null);
            setError(null);
          }}
        />
      </label>
      <FormError message={error} />
      <div className="flex flex-wrap gap-3">
        <Button
          disabled={!file}
          loading={busy && !preview}
          onClick={async () => {
            if (!file) return;
            setBusy(true);
            setError(null);
            try {
              setPreview(await send(file, "preview"));
            } catch (e) {
              setError(e instanceof Error ? e.message : "Couldn't check the file");
            } finally {
              setBusy(false);
            }
          }}
        >
          Check file
        </Button>
        {preview && preview.valid > 0 && !done ? (
          <Button
            variant="secondary"
            loading={busy}
            onClick={async () => {
              if (!file) return;
              setBusy(true);
              setError(null);
              try {
                const r = await send(file, "commit");
                setDone(r);
                toast.success(`${r.created} draft${r.created === 1 ? "" : "s"} created`);
                router.refresh();
              } catch (e) {
                setError(e instanceof Error ? e.message : "Import failed");
              } finally {
                setBusy(false);
              }
            }}
          >
            Import {preview.valid} valid row{preview.valid === 1 ? "" : "s"} as drafts
          </Button>
        ) : null}
      </div>
      {done ? (
        <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
          {done.created} draft{done.created === 1 ? "" : "s"} created{done.skipped ? `, ${done.skipped} row${done.skipped === 1 ? "" : "s"} skipped` : ""}. Each still needs genuine photos, confirmation and checks before it goes live.
        </p>
      ) : null}
      {preview ? (
        <div className="space-y-2">
          <p className="text-sm text-ink-700" aria-live="polite">
            <strong>{preview.total}</strong> rows · <strong className="text-emerald-700">{preview.valid} ready</strong> · <strong className={preview.invalid ? "text-rose-700" : ""}>{preview.invalid} with errors</strong> (rows with errors are skipped; fix them and upload again)
          </p>
          <div className="overflow-x-auto rounded-xl border border-cream-300 bg-white">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-cream-50 text-xs uppercase tracking-wide text-ink-500">
                <tr><th className="px-3 py-2">Row</th><th>Listing</th><th>Rent</th>{showLandlordColumn ? <th>Landlord</th> : null}<th className="pr-3">Result</th></tr>
              </thead>
              <tbody className="divide-y divide-cream-200">
                {preview.rows.map((r) => (
                  <tr key={r.row} className="align-top">
                    <td className="px-3 py-2 tabular text-ink-500">{r.row}</td>
                    <td className="py-2 pr-3"><span className="font-semibold text-ink-900">{r.title || "—"}</span><span className="block text-xs text-ink-500">{r.location}</span></td>
                    <td className="py-2 pr-3 text-xs">{r.rent}</td>
                    {showLandlordColumn ? <td className="py-2 pr-3 text-xs">{r.landlord ?? "—"}</td> : null}
                    <td className="py-2 pr-3 text-xs">
                      {r.ok ? <span className="inline-flex items-center gap-1 font-semibold text-emerald-700"><CheckCircle2 className="size-3.5" aria-hidden /> Ready</span> : <span className="inline-flex items-center gap-1 font-semibold text-rose-700"><XCircle className="size-3.5" aria-hidden /> Error</span>}
                      {r.errors.map((m) => <span key={m} className="block text-rose-700">{m}</span>)}
                      {r.warnings.map((m) => <span key={m} className="block text-amber-700">{m}</span>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}
