import { IMPORT_COLUMNS } from "@/server/services/listing-import";

/** Column reference shown above the import panel (server component). */
export function ImportColumns({ admin }: { admin: boolean }) {
  return (
    <details className="rounded-xl bg-cream-50 p-4 text-sm">
      <summary className="cursor-pointer font-semibold text-ink-900">Columns ({IMPORT_COLUMNS.filter((c) => c.required).length} required)</summary>
      <dl className="mt-3 grid gap-x-6 gap-y-1.5 sm:grid-cols-[auto_1fr]">
        {IMPORT_COLUMNS.filter((c) => admin || c.key !== "landlord_email").map((c) => (
          <div key={c.key} className="contents">
            <dt className="font-mono text-xs text-ink-800">{c.key}{c.required || (admin && c.key === "landlord_email") ? " *" : ""}</dt>
            <dd className="text-xs text-ink-600">{c.help}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
