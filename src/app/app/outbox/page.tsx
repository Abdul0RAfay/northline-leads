import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { openRequest } from "@/lib/request";
import { listOutbox } from "@/server/queries";

const STATUS: Record<string, string> = {
  logged: "text-muted",
  sent: "text-accent",
  failed: "text-danger",
};

export default async function OutboxPage() {
  await openRequest();
  const data = await listOutbox();
  return (
    <>
      <PageHeader title="Outbox" />
      <p className="mb-3 text-[13px] text-muted">{data.integration.label}</p>
      {data.integration.mode === "logged" ? (
        <p className="mb-3 text-[13px]">
          These messages are logged here. They have not been sent.
        </p>
      ) : null}
      <div className="panel overflow-x-auto">
        {data.rows.length === 0 ? (
          <p className="px-3 py-8 text-[13px] text-muted">No messages yet.</p>
        ) : (
          <table className="grid-table">
            <thead>
              <tr>
                <th>When</th>
                <th>Kind</th>
                <th>To</th>
                <th>Subject</th>
                <th>Status</th>
                <th>Lead</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row) => (
                <tr key={row.id}>
                  <td className="num text-muted">{row.when}</td>
                  <td>{row.kind}</td>
                  <td>{row.to}</td>
                  <td>
                    <Link href={`/app/outbox/${row.id}`} className="underline decoration-line underline-offset-2">
                      {row.subject}
                    </Link>
                  </td>
                  <td className={STATUS[row.status] ?? ""}>
                    {row.status === "logged" ? "Logged" : row.status === "sent" ? "Sent" : "Failed"}
                  </td>
                  <td className="num">
                    {row.leadId ? <Link href={`/app/leads/${row.leadId}`}>{row.leadNo}</Link> : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
