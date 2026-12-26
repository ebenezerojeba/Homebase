import { notFound } from "next/navigation";
import { ManageExit } from "@/components/exit/manage-view";
import { AppError } from "@/lib/errors";
import { requirePageActor } from "@/server/auth/current";
import { getManagedExit } from "@/server/services/exit-listings";

export const metadata = { title: "Manage listing" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePageActor("landlord");
  const data = await getManagedExit(actor, (await params).id).catch((e: unknown) => {
    if (e instanceof AppError) return null;
    throw e;
  });
  if (!data) notFound();
  return <ManageExit actor={actor} data={data} />;
}
