import { redirect } from "next/navigation";
import type { Actor } from "@/server/auth/actor";

/** Page-level RBAC for admin sections (the APIs enforce the same permission). */
export function forbiddenUnless(actor: Actor, permission: string) {
  if (!(actor.permissions ?? []).includes(permission)) redirect("/admin?denied=1");
}
