import { redirect } from "next/navigation";
import { Notice, PageHeader } from "@/components/ui";
import { roleLabel } from "@/lib/format";
import { firstParam } from "@/lib/notices";
import { requireUser } from "@/lib/session";
import { addUserAction, resetDemoAction, saveSettingsAction, updateUserAction } from "@/server/actions";
import { openRequest } from "@/lib/request";
import { getSettingsData } from "@/server/queries";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await openRequest();
  const [user, params] = await Promise.all([requireUser(), searchParams]);
  if (user.role !== "admin") redirect("/app");
  const data = await getSettingsData();
  return (
    <>
      <PageHeader title="Settings" />
      <Notice code={firstParam(params.notice)} />
      <form action={saveSettingsAction} className="panel max-w-xl space-y-3 p-3">
        <h2 className="text-[13px] font-medium">Enquiry handling</h2>
        <label className="field">
          <span>Default owner</span>
          <select className="control" name="defaultOwnerId" defaultValue={data.defaultOwnerId}>
            <option value="">Unassigned</option>
            {data.owners.map((owner) => (
              <option key={owner.id} value={owner.id}>
                {owner.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>First follow-up, business days after the enquiry</span>
          <input
            className="control"
            name="firstFollowUpBusinessDays"
            type="number"
            min={1}
            max={10}
            defaultValue={data.firstFollowUpBusinessDays}
          />
        </label>
        <label className="field">
          <span>Notification recipients, one email per line</span>
          <textarea className="control min-h-20" name="notifyEmails" defaultValue={data.notifyEmails} />
        </label>
        <label className="field">
          <span>Services on the website form, one per line</span>
          <textarea className="control min-h-24" name="services" defaultValue={data.services} />
        </label>
        <button className="btn btn-primary" type="submit">
          Save settings
        </button>
      </form>
      <section className="panel mt-4 overflow-x-auto">
        <h2 className="border-b border-line px-3 py-2 text-[13px] font-medium">Team</h2>
        <ul className="divide-y divide-line">
          {data.users.map((member) => (
            <li key={member.id} className="px-3 py-3">
              <form action={updateUserAction} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="userId" value={member.id} />
                <div>
                  <p className="text-[13px]">{member.name}</p>
                  <p className="text-[12px] text-muted">{member.email}</p>
                </div>
                <label className="field">
                  <span>Role</span>
                  <select className="control" name="role" defaultValue={member.role}>
                    <option value="admin">{roleLabel("admin")}</option>
                    <option value="sales">{roleLabel("sales")}</option>
                    <option value="viewer">{roleLabel("viewer")}</option>
                  </select>
                </label>
                <label className="flex items-center gap-2 pb-2 text-[13px]">
                  <input type="checkbox" name="active" defaultChecked={member.active} />
                  Active
                </label>
                <label className="field">
                  <span>New password</span>
                  <input className="control" name="password" type="password" autoComplete="new-password" />
                </label>
                <button className="btn btn-secondary" type="submit">
                  Update
                </button>
              </form>
            </li>
          ))}
        </ul>
      </section>
      <form action={addUserAction} className="panel mt-4 grid max-w-xl gap-2 p-3 sm:grid-cols-2">
        <h2 className="text-[13px] font-medium sm:col-span-2">Add a team member</h2>
        <label className="field">
          <span>Name</span>
          <input className="control" name="name" required />
        </label>
        <label className="field">
          <span>Email</span>
          <input className="control" name="email" type="email" required />
        </label>
        <label className="field">
          <span>Role</span>
          <select className="control" name="role" defaultValue="sales">
            <option value="admin">Admin</option>
            <option value="sales">Sales</option>
            <option value="viewer">Viewer</option>
          </select>
        </label>
        <label className="field">
          <span>Password</span>
          <input className="control" name="password" type="password" minLength={8} required />
        </label>
        <button className="btn btn-secondary sm:col-span-2 sm:w-fit" type="submit">
          Add
        </button>
      </form>
      <form action={resetDemoAction} className="panel mt-4 max-w-xl space-y-2 p-3">
        <h2 className="text-[13px] font-medium">Reset demo data</h2>
        <p className="text-[13px] text-muted">
          Restores the 18 studio leads, the sheet, and the outbox. The three staff accounts keep
          their sign-in.
        </p>
        <label className="flex items-center gap-2 text-[13px]">
          <input type="checkbox" name="confirm" value="yes" required />
          Replace the current leads
        </label>
        <button className="btn btn-secondary" type="submit">
          Reset demo data
        </button>
      </form>
    </>
  );
}
