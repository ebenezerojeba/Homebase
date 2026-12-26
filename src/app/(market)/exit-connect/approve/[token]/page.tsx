import type { Metadata } from "next";
import Link from "next/link";
import { ApprovalDecision } from "@/components/exit/approval-decision";
import { ApprovalSummary } from "@/components/exit/approval-summary";
import { buttonClass } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { APP_NAME } from "@/lib/brand";
import { formatDate } from "@/lib/dates";
import { getActor } from "@/server/auth/current";
import { approvalByToken } from "@/server/services/exit-approvals";

export const metadata: Metadata = { title: `Approve a listing — ${APP_NAME}`, robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function ApproveByLink({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [actor, a] = await Promise.all([getActor(), approvalByToken(token)]);
  if (!a) {
    return (
      <main id="main" className="mx-auto max-w-xl px-4 py-16 sm:px-6">
        <h1 className="text-4xl font-bold leading-none text-ink-900">This link no longer works</h1>
        <p className="mt-4 text-ink-700">It has been answered, replaced by a newer request, or has expired. Nothing was approved by opening it.</p>
        <p className="mt-2 text-ink-700">If you still expect a request, ask your tenant to send a new one.</p>
        <Link href={actor?.role === "landlord" ? "/landlord/exit-connect" : "/login"} className={buttonClass("primary", "lg", "mt-6")}>{actor?.role === "landlord" ? "See your requests" : "Sign in"}</Link>
      </main>
    );
  }
  const first = a.tenantName.split(" ")[0];
  return (
    <main id="main" className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <h1 className="max-w-[20ch] text-4xl font-bold leading-[1.02] tracking-[-0.02em] text-ink-900 sm:text-5xl">{first} is moving out and wants to find you a new tenant</h1>
      <p className="mt-4 max-w-prose text-lg text-ink-700">Check the details. Nothing is approved until you say so, and you choose who moves in.</p>
      <div className="mt-10 grid gap-10 lg:grid-cols-[1.4fr_1fr] lg:gap-14">
        <ApprovalSummary a={a} />
        <aside className="h-fit rounded-2xl border-2 border-ink-900 bg-white p-5 lg:sticky lg:top-24">
          <h2 className="mb-4 text-2xl font-bold text-ink-900">Your decision</h2>
          {actor?.role === "landlord" ? (
            actor.emailVerified ? <ApprovalDecision approvalId={a.id} listingId={a.listingId} token={token} tenantName={a.tenantName} /> : <Alert tone="warning" title="Verify your email first">Open the link we sent you when you registered, then open this request again.</Alert>
          ) : actor ? (
            <p className="text-ink-700">You&apos;re signed in with a renter account. Sign out, then open this link again and sign in as a landlord.</p>
          ) : (
            <div className="space-y-3">
              <p className="text-ink-700">Sign in so we know the answer came from you.</p>
              <Link href={`/login?next=/exit-connect/approve/${encodeURIComponent(token)}`} className={buttonClass("primary", "lg", "w-full")}>Sign in as a landlord</Link>
              <Link href="/register?role=landlord" className={buttonClass("outline", "lg", "w-full")}>Create a landlord account</Link>
              <p className="text-sm text-ink-600">New here? Create your account, confirm your email, then open the link in the approval email again.</p>
            </div>
          )}
          <p className="mt-5 border-t border-cream-300 pt-4 text-sm text-ink-600">Don&apos;t know {first}? Decline, or ignore this. The request expires on {formatDate(a.expiresAt)}.</p>
        </aside>
      </div>
    </main>
  );
}
