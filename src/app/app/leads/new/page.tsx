import { redirect } from "next/navigation";
import { ManualLeadForm } from "@/components/lead-forms";
import { PageHeader } from "@/components/ui";
import { canWrite } from "@/lib/permissions";
import { requireUser } from "@/lib/session";
import { openRequest } from "@/lib/request";
import { getPublicServices } from "@/server/queries";

export default async function NewLeadPage() {
  await openRequest();
  const user = await requireUser();
  if (!canWrite(user.role)) redirect("/app/leads");
  const services = await getPublicServices();
  return (
    <>
      <PageHeader title="Add a lead" />
      <p className="mb-4 max-w-xl text-[13px] text-muted">
        Use this for a phone call or a walk-in. The sheet row, notification, and first follow-up
        run after the lead is saved.
      </p>
      <ManualLeadForm services={services} />
    </>
  );
}
