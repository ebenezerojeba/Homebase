import { AppShell, type NavItem } from "@/components/shell/app-shell";
import { requirePageActor } from "@/server/auth/current";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const actor = await requirePageActor("admin");
  const can = (p: string) => (actor.permissions ?? []).includes(p);
  const nav: NavItem[] = [
    { href: "/admin", label: "Operations", icon: "admin", primary: true },
    ...(can("moderation") ? [{ href: "/admin/listings", label: "Listing moderation", icon: "listings", primary: true } as NavItem, { href: "/admin/reports", label: "Reports", icon: "flag" } as NavItem] : []),
    ...(can("verification") ? [{ href: "/admin/verification", label: "Verification", icon: "verification" } as NavItem] : []),
    ...(can("commute_data") ? [{ href: "/admin/commute", label: "Commute data", icon: "commute" } as NavItem] : []),
    { href: "/admin/users", label: "Users", icon: "tenants", primary: true },
    { href: "/admin/data-requests", label: "Data requests", icon: "documents" },
    { href: "/admin/audit", label: "Audit log", icon: "record", primary: true },
  ];
  return (
    <AppShell nav={nav} root="/admin" user={{ name: actor.name, roleLabel: "Platform admin" }}>
      {children}
    </AppShell>
  );
}
