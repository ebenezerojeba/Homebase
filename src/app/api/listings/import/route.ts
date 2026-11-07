import { errors } from "@/lib/errors";
import { RULES } from "@/server/auth/rate-limit";
import { authed } from "@/server/http";
import { MAX_IMPORT_BYTES, commitImport, previewImport } from "@/server/services/listing-import";

/**
 * CSV / Excel import for admins and approved property partners.
 * mode=preview validates every row and reports errors without saving; mode=commit creates drafts for valid rows.
 */
export const POST = authed({ roles: ["admin", "landlord"], rateLimit: RULES.upload }, async ({ req, actor }) => {
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_IMPORT_BYTES + 64 * 1024) throw errors.tooLarge("Import files must be 2 MB or smaller");
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw errors.badRequest("Expected a file upload");
  }
  const file = form.get("file");
  if (!(file instanceof File)) throw errors.validation("Choose a CSV or Excel file");
  if (file.size > MAX_IMPORT_BYTES) throw errors.tooLarge("Import files must be 2 MB or smaller");
  const buf = Buffer.from(await file.arrayBuffer());
  const mode = form.get("mode") === "commit" ? "commit" : "preview";
  return mode === "commit" ? commitImport(actor, file.name, buf) : previewImport(actor, file.name, buf);
});
