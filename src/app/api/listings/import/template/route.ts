import { authed } from "@/server/http";
import { importTemplateCsv } from "@/server/services/listing-import";

/** Header-only template (no sample rows, so nothing can be mistaken for a real listing). */
export const GET = authed({ roles: ["admin", "landlord"] }, async () => {
  return new Response(importTemplateCsv(), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="homebase-listings-template.csv"' },
  });
});
