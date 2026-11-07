import { redirect } from "next/navigation";

/** Notification links point here; applications live alongside inspections. */
export default function TenantApplications() {
  redirect("/tenant/viewings");
}
