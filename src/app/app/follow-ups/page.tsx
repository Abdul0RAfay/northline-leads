import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { canWrite } from "@/lib/permissions";
import { requireUser } from "@/lib/session";
import { completeFollowUpAction, rescheduleFollowUpAction } from "@/server/actions";
import { openRequest } from "@/lib/request";
import { listFollowUps } from "@/server/queries";

export default async function FollowUpsPage() {
  const now = await openRequest();
  const [user, data] = await Promise.all([requireUser(), listFollowUps(now)]);
  const writer = canWrite(user.role);
  const groups = [
    { title: "Overdue", items: data.overdue },
    { title: "Today", items: data.today },
    { title: "Upcoming", items: data.upcoming },
    { title: "Done", items: data.done },
  ];
  return (
    <>
      <PageHeader title="Follow-ups" />
      <div className="grid gap-3 lg:grid-cols-2">
        {groups.map((group) => (
          <section key={group.title} className="panel">
            <h2 className="border-b border-line px-3 py-2 text-[13px] font-medium">
              {group.title} <span className="num text-muted">{group.items.length}</span>
            </h2>
            {group.items.length === 0 ? (
              <p className="px-3 py-6 text-[13px] text-muted">Nothing in {group.title.toLowerCase()}.</p>
            ) : (
              <ul className="divide-y divide-line">
                {group.items.map((item) => (
                  <li key={item.id} className="px-3 py-2 text-[13px]">
                    <p>
                      <Link href={`/app/leads/${item.leadId}`} className="underline">
                        {item.leadName}
                      </Link>{" "}
                      <span className="num text-muted">{item.leadNo}</span>
                    </p>
                    <p className={item.overdue ? "text-danger" : "text-muted"}>
                      {item.title} · {item.due}
                      {item.overdue ? " overdue" : ""} · {item.assignee}
                    </p>
                    {writer && item.status === "open" ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        <form action={completeFollowUpAction} className="flex gap-2">
                          <input type="hidden" name="followUpId" value={item.id} />
                          <input type="hidden" name="returnTo" value="/app/follow-ups" />
                          <input className="control w-40" name="outcome" placeholder="Outcome" />
                          <button className="btn btn-secondary" type="submit">
                            Done
                          </button>
                        </form>
                        <form action={rescheduleFollowUpAction} className="flex gap-2">
                          <input type="hidden" name="followUpId" value={item.id} />
                          <input type="hidden" name="returnTo" value="/app/follow-ups" />
                          <input className="control w-auto" type="date" name="due" required />
                          <button className="btn btn-secondary" type="submit">
                            Move
                          </button>
                        </form>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </>
  );
}
