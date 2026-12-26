import { ExitWizard } from "@/components/exit/wizard";
import { PageHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { requirePageActor } from "@/server/auth/current";
import { exitPrefills } from "@/server/services/exit-listings";
import { filterOptions } from "@/server/services/market-ui";

export const metadata = { title: "Announce your move" };

export default async function NewExitListing() {
  const actor = await requirePageActor("tenant");
  const [prefills, opts] = await Promise.all([exitPrefills(actor), filterOptions(actor)]);
  return (
    <>
      <PageHeader title="Announce your move" description="This is saved as a draft. Nobody sees it until you ask your landlord to approve it." />
      {actor.emailVerified ? <ExitWizard prefills={prefills} neighbourhoods={opts.neighbourhoods} /> : <Alert tone="warning" title="Verify your email first">Open the link we emailed you, then come back to this page.</Alert>}
    </>
  );
}
