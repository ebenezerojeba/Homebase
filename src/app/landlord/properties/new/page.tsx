import { Card, CardBody, PageHeader } from "@/components/ui/card";
import { PropertyForm } from "@/components/landlord/property-forms";
import { requirePageActor } from "@/server/auth/current";
import { BackLink } from "@/components/ui/misc";

export const metadata = { title: "Add property" };

export default async function NewPropertyPage() {
  await requirePageActor("landlord");
  return (
    <>
      <PageHeader title="Add a property" back={<BackLink href="/landlord/properties">Properties</BackLink>} />
      <Card className="max-w-2xl">
        <CardBody className="py-6">
          <PropertyForm />
        </CardBody>
      </Card>
    </>
  );
}
