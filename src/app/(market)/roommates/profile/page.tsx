import Link from "next/link";
import { LAUNCH_STATES } from "@/lib/launch";
import { redirect } from "next/navigation";
import { RoommateProfileForm } from "@/components/market/roommate-profile-form";
import { getActor } from "@/server/auth/current";
import { filterOptions } from "@/server/services/market-ui";
import { getMyRoommateProfile } from "@/server/services/roommates";

export const metadata = { title: "My roommate profile", robots: { index: false } };

export default async function RoommateProfileEditPage() {
  const actor = await getActor();
  if (!actor) redirect("/login?next=/roommates/profile");
  if (actor.role !== "tenant") redirect("/roommates");
  const [p, opts] = await Promise.all([getMyRoommateProfile(actor), filterOptions(actor)]);
  const initial = p
    ? {
        displayName: p.displayName,
        discoverable: p.discoverable,
        visibleFields: p.visibleFields,
        occupation: p.occupation,
        institutionId: p.institutionId?.toString() ?? "",
        campus: p.campus ?? "",
        preferredAreas: p.preferredAreas.join(", "),
        budgetMinMonthlyNaira: String(Math.round(p.budgetMinMonthlyKobo / 100)),
        budgetMaxMonthlyNaira: String(Math.round(p.budgetMaxMonthlyKobo / 100)),
        arrangement: p.arrangement,
        moveInDate: new Date(p.moveInDate).toISOString().slice(0, 10),
        lookingForRoommate: p.lookingForRoommate,
        lifestyle: p.lifestyle,
        bio: p.bio ?? "",
      }
    : null;
  const institutions = await (await import("@/server/models")).Institution.find({ state: { $in: LAUNCH_STATES } }).sort({ shortName: 1 }).select("name shortName").lean();
  return (
    <main id="main" className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      <div>
        <Link href="/roommates" className="text-sm font-semibold text-ink-500 hover:text-ink-900">← Back to matches</Link>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-ink-900">{p ? "Edit your roommate profile" : "Create your roommate profile"}</h1>
        <p className="text-sm text-ink-600">We match on budget, location, timing and lifestyle only. We never ask about ethnicity, religion, tribe or similar characteristics.</p>
      </div>
      <RoommateProfileForm initial={initial} defaultName={actor.name.split(" ")[0] ?? ""} institutions={institutions.map((i) => ({ id: i._id.toString(), name: `${i.shortName} — ${i.name}` }))} hasZones={opts.zones.length > 0} />
    </main>
  );
}
