import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ReportButton } from "@/components/market/report-button";
import { BlockButton, ConnectButton, LIFESTYLE_LABELS, LikeButton, ScoreRing } from "@/components/market/roommate-ui";
import { AppError } from "@/lib/errors";
import { formatKobo } from "@/lib/money";
import { getActor } from "@/server/auth/current";
import { connectDb } from "@/server/db";
import { RoommateConnection } from "@/server/models";
import { viewRoommateProfile } from "@/server/services/roommates";

export const metadata = { title: "Roommate profile", robots: { index: false } };

const k = (kobo: number) => formatKobo(kobo).replace(/\.00$/, "");
const ARR: Record<string, string> = { own_room: "Wants own room", shared_room: "Happy to share a room", any: "Own or shared room" };

export default async function RoommateProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await getActor();
  const { id } = await params;
  if (!actor) redirect(`/login?next=/roommates/${id}`);
  if (actor.role !== "tenant") redirect("/roommates");
  let data: Awaited<ReturnType<typeof viewRoommateProfile>>;
  try {
    data = await viewRoommateProfile(actor, id);
  } catch (e) {
    if (e instanceof AppError && (e.status === 404 || e.status === 400)) notFound();
    throw e;
  }
  const { profile: p, match } = data;
  const self = p.userId === actor.userId;
  await connectDb();
  const conns = self ? [] : await RoommateConnection.find({ $or: [{ fromUserId: actor.userId, toUserId: p.userId }, { fromUserId: p.userId, toUserId: actor.userId }] }).lean();
  const liked = conns.some((c) => c.kind === "like" && c.fromUserId.toString() === actor.userId);
  const req = conns.find((c) => c.kind === "request" && ["pending", "accepted"].includes(c.status));

  return (
    <main id="main" className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      <Link href="/roommates" className="text-sm font-semibold text-ink-500 hover:text-ink-900">← Back to matches</Link>
      <section className="rounded-2xl border border-cream-300 bg-white p-6 shadow-card">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-ink-900">{p.displayName}</h1>
            <p className="text-ink-600">{[p.occupation === "student" ? "Student" : p.occupation === "professional" ? "Working professional" : p.occupation ? "Other" : null, p.institution, p.campus].filter(Boolean).join(" · ")}</p>
          </div>
          {match ? <ScoreRing score={match.score} /> : null}
        </div>
        {p.bio ? <p className="mt-4 whitespace-pre-line text-ink-700">{p.bio}</p> : null}
        <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
          {p.budget ? <Item label="Budget per month" value={`${k(p.budget.minKobo)} – ${k(p.budget.maxKobo)}`} /> : null}
          <Item label="Move-in" value={new Date(p.moveInDate).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" })} />
          <Item label="Arrangement" value={ARR[p.arrangement] ?? p.arrangement} />
          {p.preferredAreas.length ? <Item label="Preferred areas" value={p.preferredAreas.join(", ")} /> : null}
          <Item label="Cleanliness" value={`${p.lifestyle.cleanliness} / 5`} />
          {(["smoking", "pets", "sleep", "guests", "noise", "cooking"] as const).map((key) => <Item key={key} label={key[0]!.toUpperCase() + key.slice(1)} value={LIFESTYLE_LABELS[key]![p.lifestyle[key]] ?? p.lifestyle[key]} />)}
        </dl>
        {match ? (
          <div className="mt-5 grid gap-3 rounded-xl bg-cream-50 p-4 text-sm sm:grid-cols-2">
            <div><p className="font-bold text-emerald-800">In common</p><p className="text-ink-700">{match.shared.join(", ") || "—"}</p></div>
            <div><p className="font-bold text-amber-700">Worth discussing</p><p className="text-ink-700">{match.differences.join(", ") || "Nothing major"}</p></div>
          </div>
        ) : null}
        {!self ? (
          <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-cream-200 pt-4">
            <LikeButton userId={p.userId} initial={liked} />
            <ConnectButton userId={p.userId} name={p.displayName} request={req ? { status: req.status, outgoing: req.fromUserId.toString() === actor.userId } : null} />
            <span className="ml-auto flex gap-4">
              <ReportButton targetType="roommate_profile" targetId={p.id} />
              <BlockButton userId={p.userId} name={p.displayName} />
            </span>
          </div>
        ) : (
          <p className="mt-6 border-t border-cream-200 pt-4 text-sm text-ink-600">This is how others see your profile. <Link href="/roommates/profile" className="font-semibold text-emerald-700 hover:underline">Edit</Link></p>
        )}
      </section>
      <p className="text-xs text-ink-500">Meet in a public place first and never send money before you&apos;ve seen the home together.</p>
    </main>
  );
}

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">{label}</dt>
      <dd className="text-ink-900">{value}</dd>
    </div>
  );
}
