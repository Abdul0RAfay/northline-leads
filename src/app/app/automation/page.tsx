import Link from "next/link";
import { Notice, PageHeader } from "@/components/ui";
import { firstParam } from "@/lib/notices";
import { canWrite } from "@/lib/permissions";
import { requireUser } from "@/lib/session";
import { retryAllAction } from "@/server/actions";
import { openRequest } from "@/lib/request";
import { getAutomation } from "@/server/queries";

export default async function AutomationPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await openRequest();
  const [params, user, data] = await Promise.all([searchParams, requireUser(), getAutomation()]);
  return (
    <>
      <PageHeader title="Automation">
        {canWrite(user.role) && data.failures.length > 0 ? (
          <form action={retryAllAction}>
            <button className="btn btn-primary" type="submit">
              Retry failed
            </button>
          </form>
        ) : null}
      </PageHeader>
      <Notice code={firstParam(params.notice)} />
      <div className="mb-4 grid gap-3 md:grid-cols-2">
        <section className="panel p-3">
          <h2 className="text-[13px] font-medium">Sheet</h2>
          <p className="mt-1 text-[13px] text-muted">{data.sheet.label}</p>
          {data.sheetUrl ? (
            <a className="mt-2 inline-block text-[13px] text-accent" href={data.sheetUrl}>
              Open the connected sheet
            </a>
          ) : null}
        </section>
        <section className="panel p-3">
          <h2 className="text-[13px] font-medium">Email</h2>
          <p className="mt-1 text-[13px] text-muted">{data.email.label}</p>
          {data.email.mode === "logged" ? (
            <p className="mt-2 text-[13px]">Logged messages are not sent.</p>
          ) : null}
        </section>
      </div>
      <ol className="panel divide-y divide-line">
        {data.steps.map((step, index) => (
          <li key={step.label} className="flex gap-3 px-3 py-2 text-[13px]">
            <span className="num text-muted">{index + 1}</span>
            <span>
              <span className="font-medium">{step.label}</span>
              <span className="text-muted"> — {step.detail}</span>
            </span>
          </li>
        ))}
      </ol>
      <section className="panel mt-4">
        <h2 className="border-b border-line px-3 py-2 text-[13px] font-medium">Failed steps</h2>
        {data.failures.length === 0 ? (
          <p className="px-3 py-6 text-[13px] text-muted">No failed steps.</p>
        ) : (
          <ul className="divide-y divide-line">
            {data.failures.map((item) => (
              <li key={`${item.leadId}-${item.step}`} className="px-3 py-2 text-[13px]">
                <Link href={`/app/leads/${item.leadId}`} className="underline">
                  {item.leadNo} {item.name}
                </Link>
                <p className="text-danger">
                  {item.stepLabel} failed — {item.error} · {item.attempts} attempts
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="panel mt-4 overflow-x-auto">
        <h2 className="border-b border-line px-3 py-2 text-[13px] font-medium">Recent runs</h2>
        {data.runs.length === 0 ? (
          <p className="px-3 py-6 text-[13px] text-muted">No runs yet.</p>
        ) : (
          <table className="grid-table">
            <thead>
              <tr>
                <th>When</th>
                <th>Lead</th>
                <th>Step</th>
                <th>Trigger</th>
                <th>Result</th>
                <th>Mode</th>
                <th>Error</th>
              </tr>
            </thead>
            <tbody>
              {data.runs.map((run) => (
                <tr key={run.id}>
                  <td className="num text-muted">{run.when}</td>
                  <td className="num">
                    <Link href={`/app/leads/${run.leadId}`}>{run.leadNo}</Link>
                  </td>
                  <td>{run.step}</td>
                  <td>{run.trigger}</td>
                  <td className={run.result === "failed" ? "text-danger" : ""}>{run.result}</td>
                  <td className="text-muted">{run.mode}</td>
                  <td className="text-danger">{run.error}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
