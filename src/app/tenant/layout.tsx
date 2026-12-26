import { AppShell, type NavItem } from "@/components/shell/app-shell";
import { requirePageActor } from "@/server/auth/current";
import { totalUnreadMessages } from "@/server/services/messaging";
import { unreadNotificationCount } from "@/server/services/notifications";
import { connectDb } from "@/server/db";
import { Tenancy } from "@/server/models";
import type { Actor } from "@/server/auth/actor";

async function hasAnyTenancy(actor: Actor) {
  await connectDb();
  return Boolean(await Tenancy.exists({ tenantId: actor.userId }));
}

export default async function TenantLayout({ children }: { children: React.ReactNode }) {
  const actor = await requirePageActor("tenant");
  const [messages, notifications, hasTenancy] = await Promise.all([totalUnreadMessages(actor), unreadNotificationCount(actor), hasAnyTenancy(actor)]);
  // Renters with a tenancy see rent/repairs first; home-seekers see search tools first.
  const tenancyNav: NavItem[] = [
    { href: "/tenant/tenancy", label: "My tenancy", icon: "tenancies" },
    { href: "/tenant/payments", label: "Rent & payments", icon: "payments", primary: hasTenancy },
    { href: "/tenant/receipts", label: "Receipts & statements", icon: "receipts" },
    { href: "/tenant/maintenance", label: "Maintenance", icon: "maintenance", primary: hasTenancy },
    { href: "/tenant/documents", label: "Documents", icon: "documents" },
    { href: "/tenant/record", label: "Shared tenancy record", icon: "record" },
  ];
  const searchNav: NavItem[] = [
    { href: "/homes", label: "Find a home", icon: "search", primary: !hasTenancy },
    { href: "/tenant/saved", label: "Saved homes", icon: "saved", primary: !hasTenancy },
    { href: "/tenant/exit-connect", label: "Moving out", icon: "exit" },
    { href: "/exit-connect", label: "Upcoming vacancies", icon: "overview" },
    { href: "/tenant/viewings", label: "Inspections & applications", icon: "viewings" },
    { href: "/tenant/roommates", label: "Roommates", icon: "roommates" },
    { href: "/tenant/rooms", label: "Room sharing", icon: "rooms" },
    { href: "/tenant/commute", label: "Commute & budget", icon: "commute" },
  ];
  const nav: NavItem[] = [
    { href: "/tenant", label: "Home", icon: "home", primary: true },
    ...(hasTenancy ? [...tenancyNav, ...searchNav] : [...searchNav, ...tenancyNav]),
    { href: "/tenant/messages", label: "Messages", icon: "messages", badge: messages, primary: true },
    { href: "/tenant/notifications", label: "Notifications", icon: "notifications", badge: notifications },
    { href: "/tenant/profile", label: "Profile", icon: "profile" },
  ];
  return (
    <AppShell nav={nav} root="/tenant" user={{ name: actor.name, roleLabel: hasTenancy ? "Tenant" : "Renter" }}>
      {children}
    </AppShell>
  );
}
