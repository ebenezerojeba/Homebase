import { KeyRound } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import Link from "next/link";

/** A tenancy page before there is a tenancy: says what will be here and how to get it. */
export function NoTenancy({ title, description }: { title: string; description: string }) {
  return (
    <>
      <PageHeader title={title} />
      <EmptyState icon={<KeyRound className="size-6" />} title="No tenancy yet" description={`${description} Your landlord sends an invitation by email, and accepting it connects you.`} action={<Link href="/homes" className={buttonClass("primary")}>Find a home</Link>} />
    </>
  );
}
