import Link from "next/link";
import { StageDot, PageHeader, Notice } from "@/components/ui";
import { PIPELINE_STATUSES } from "@/lib/constants";
import { statusLabel } from "@/lib/format";
import { firstParam } from "@/lib/notices";
import { openRequest } from "@/lib/request";
import { getDashboard } from "@/server/queries";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const data = await getDashboard(await openRequest());
  return (
    <>
      <PageHeader title="Dashboard" />
      <Notice code={firstParam(params.notice)} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="New today" value={data.newToday} href="/app/leads?stage=new" />
        <Stat label="Due today" value={data.dueToday} href="/app/follow-ups" />
        <Stat label="Overdue" value={data.overdue} href="/app/follow-ups" warn={data.overdue > 0} />
        <Stat
          label="Failed steps"
          value={data.failedSteps}
          href="/app/automation"
          warn={data.failedSteps > 0}
        />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
        <section className="panel p-3">
          <h2 className="text-[13px] font-medium">Pipeline</h2>
          <ul className="mt-2 space-y-1.5 text-[13px]">
            {PIPELINE_STATUSES.map((status) => (
              <li key={status} className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <StageDot status={status} />
                  {statusLabel(status)}
                </span>
                <span className="num text-muted">{data.stages[status]}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="panel overflow-x-auto">
          <h2 className="border-b border-line px-3 py-2 text-[13px] font-medium">Recent enquiries</h2>
          {data.recent.length === 0 ? (
            <p className="px-3 py-8 text-[13px] text-muted">
              No enquiries yet. They appear here when the website form is used.
            </p>
          ) : (
            <table className="grid-table">
              <thead>
                <tr>
                  <th>Lead</th>
                  <th>Name</th>
                  <th>Service</th>
                  <th>Stage</th>
                  <th>Received</th>
                </tr>
              </thead>
              <tbody>
                {data.recent.map((lead) => (
                  <tr key={lead.id}>
                    <td className="num">
                      <Link href={`/app/leads/${lead.id}`} className="underline decoration-line underline-offset-2">
                        {lead.leadNo}
                      </Link>
                    </td>
                    <td>{lead.name}</td>
                    <td className="text-muted">{lead.service}</td>
                    <td>
                      <span className="inline-flex items-center gap-1.5">
                        <StageDot status={lead.status} />
                        {lead.statusLabel}
                      </span>
                    </td>
                    <td className="num text-muted">{lead.when}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </>
  );
}

function Stat({
  label,
  value,
  href,
  warn = false,
}: {
  label: string;
  value: number;
  href: string;
  warn?: boolean;
}) {
  return (
    <Link href={href} className="panel block px-3 py-3">
      <p className="text-[13px] text-muted">{label}</p>
      <p className={`num mt-1 text-[22px] font-medium ${warn ? "text-danger" : ""}`}>{value}</p>
    </Link>
  );
}
