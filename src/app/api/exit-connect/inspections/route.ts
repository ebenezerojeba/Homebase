import { authed, parseQuery } from "@/server/http";
import { exitInspectionQuery, listInspections } from "@/server/services/exit-inspections";

export const GET = authed({ roles: ["tenant", "landlord"] }, async ({ req, actor }) => listInspections(actor, parseQuery(req, exitInspectionQuery)));
