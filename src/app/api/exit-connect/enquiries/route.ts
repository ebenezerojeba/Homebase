import { authed, parseQuery } from "@/server/http";
import { exitEnquiryQuery, listExitEnquiries } from "@/server/services/exit-enquiries";

export const GET = authed({ roles: ["tenant", "landlord"] }, async ({ req, actor }) => listExitEnquiries(actor, parseQuery(req, exitEnquiryQuery)));
