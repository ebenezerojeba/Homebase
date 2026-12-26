import { authed } from "@/server/http";
import { landlordApprovals } from "@/server/services/exit-approvals";

export const GET = authed({ roles: ["landlord"] }, async ({ actor }) => ({ items: await landlordApprovals(actor) }));
