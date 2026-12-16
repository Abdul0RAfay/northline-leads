import Link from "next/link";
import { notFound } from "next/navigation";
import { DetailsForm, LogTouch, StageOwner } from "@/components/lead-forms";
import { Notice, StageDot } from "@/components/ui";
import { firstParam } from "@/lib/notices";
import { canWrite } from "@/lib/permissions";
import { requireUser } from "@/lib/session";
import { completeFollowUpAction, rescheduleFollowUpAction, retryStepAction } from "@/server/actions";
import { openRequest } from "@/lib/request";
import { getLead } from "@/server/queries";

export default async function LeadPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, query, user, now] = await Promise.all([
    params,
    searchParams,
    requireUser(),
    openRequest(),
  ]);
  const lead = await getLead(id, now);
  if (!lead) notFound();
  const writer = canWrite(user.role);
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0 space-y-4">
        <div>
          <p className="text-[13px] text-muted">
            <Link href="/app/leads">Leads</Link>
            <span className="num"> · {lead.leadNo}</span>
          </p>
          <h1 className="mt-1 flex items-center gap-2 text-[20px] font-medium tracking-tight">
            <StageDot status={lead.status} />
            {lead.name}
          </h1>
          <p className="mt-1 text-[13px] text-muted">
            {lead.source} · {lead.received} PKT
          </p>
        </div>
        <Notice code={firstParam(query.notice)} />
        {lead.spam ? (
          <p className="border border-line bg-white px-3 py-2 text-[13px]">
            Marked as spam. Sheet, email, and follow-up were skipped.
          </p>
        ) : null}
        {lead.original ? (
          <p className="border border-line bg-white px-3 py-2 text-[13px]">
            Repeat enquiry, linked to{" "}
            <Link href={`/app/leads/${lead.original.id}`} className="underline">
              {lead.original.leadNo} {lead.original.name}
            </Link>
            .
          </p>
        ) : null}
        <section className="panel p-3">
          <h2 className="text-[13px] font-medium">Enquiry</h2>
          <p className="mt-2 whitespace-pre-wrap text-[14px]">{lead.message}</p>
          <p className="mt-2 text-[13px] text-muted">
            {lead.service}
            {lead.budget ? ` · ${lead.budget}` : ""}
            {lead.preferredContactTime ? ` · ${lead.preferredContactTime}` : ""}
          </p>
        </section>
        <section className="panel p-3">
          <h2 className="mb-2 text-[13px] font-medium">Log a call, email, meeting, or note</h2>
          <LogTouch leadId={lead.id} canWrite={writer} />
          {!writer ? <p className="text-[13px] text-muted">Viewers can read this lead. They cannot log activity.</p> : null}
        </section>
        <section className="panel">
          <h2 className="border-b border-line px-3 py-2 text-[13px] font-medium">Activity</h2>
          {lead.activity.length === 0 ? (
            <p className="px-3 py-6 text-[13px] text-muted">No activity on this lead yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {lead.activity.map((item) => (
                <li key={item.id} className="px-3 py-2">
                  <p className="text-[12px] text-muted">
                    {item.typeLabel} · {item.actor} · <span className="num">{item.when}</span>
                  </p>
                  <p className="text-[13px]">{item.summary}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <div className="space-y-4">
        <section className="panel p-3">
          <StageOwner
            leadId={lead.id}
            status={lead.status}
            ownerId={lead.ownerId}
            owners={lead.owners}
            canWrite={writer}
          />
          <p className="mt-2 text-[13px]">
            {lead.email}
            {lead.phone ? ` · ${lead.phone}` : ""}
          </p>
          {lead.company ? <p className="text-[13px] text-muted">{lead.company}</p> : null}
        </section>
        <section className="panel">
          <h2 className="border-b border-line px-3 py-2 text-[13px] font-medium">Automation</h2>
          <ul className="divide-y divide-line">
            {lead.checklist.map((step) => (
              <li key={step.name} className="px-3 py-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[13px]">{step.label}</p>
                    <p className={`text-[12px] ${step.status === "failed" ? "text-danger" : "text-muted"}`}>
                      {step.detail}
                      {step.attempts ? ` · ${step.attempts} attempt${step.attempts === 1 ? "" : "s"}` : ""}
                    </p>
                  </div>
                  {writer && step.canRetry ? (
                    <form action={retryStepAction}>
                      <input type="hidden" name="leadId" value={lead.id} />
                      <input type="hidden" name="step" value={step.name} />
                      <button className="btn btn-secondary" type="submit">
                        Retry
                      </button>
                    </form>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </section>
        <section className="panel">
          <h2 className="border-b border-line px-3 py-2 text-[13px] font-medium">Follow-ups</h2>
          {lead.followUps.length === 0 ? (
            <p className="px-3 py-4 text-[13px] text-muted">No follow-up on this lead.</p>
          ) : (
            <ul className="divide-y divide-line">
              {lead.followUps.map((item) => (
                <li key={item.id} className="px-3 py-2 text-[13px]">
                  <p>
                    {item.title}{" "}
                    <span className={item.overdue ? "text-danger" : "text-muted"}>
                      {item.due}
                      {item.overdue ? " overdue" : ""}
                    </span>
                  </p>
                  <p className="text-[12px] text-muted">
                    {item.assignee} · {item.status}
                    {item.outcome ? ` · ${item.outcome}` : ""}
                  </p>
                  {writer && item.status === "open" ? (
                    <div className="mt-2 space-y-2">
                      <form action={completeFollowUpAction} className="flex gap-2">
                        <input type="hidden" name="followUpId" value={item.id} />
                        <input type="hidden" name="returnTo" value={`/app/leads/${lead.id}`} />
                        <input className="control" name="outcome" placeholder="Outcome" />
                        <button className="btn btn-secondary" type="submit">
                          Done
                        </button>
                      </form>
                      <form action={rescheduleFollowUpAction} className="flex gap-2">
                        <input type="hidden" name="followUpId" value={item.id} />
                        <input type="hidden" name="returnTo" value={`/app/leads/${lead.id}`} />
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
        {lead.repeats.length ? (
          <section className="panel p-3">
            <h2 className="text-[13px] font-medium">Repeat enquiries</h2>
            <ul className="mt-2 space-y-1 text-[13px]">
              {lead.repeats.map((item) => (
                <li key={item.id}>
                  <Link href={`/app/leads/${item.id}`} className="underline">
                    {item.leadNo}
                  </Link>{" "}
                  <span className="text-muted">{item.when}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <section className="panel p-3">
          <h2 className="mb-2 text-[13px] font-medium">Details</h2>
          <DetailsForm lead={lead} services={lead.services} canWrite={writer} />
        </section>
      </div>
    </div>
  );
}
