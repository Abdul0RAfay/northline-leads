import Link from "next/link";
import { notFound } from "next/navigation";
import { openRequest } from "@/lib/request";
import { getOutboxMessage } from "@/server/queries";

export default async function OutboxMessagePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await openRequest();
  const message = await getOutboxMessage(id);
  if (!message) notFound();
  const status =
    message.status === "logged" ? "Logged, not sent" : message.status === "sent" ? "Sent" : "Failed";
  return (
    <div className="max-w-3xl">
      <p className="text-[13px] text-muted">
        <Link href="/app/outbox">Outbox</Link>
      </p>
      <h1 className="mt-2 text-[18px] font-medium">{message.subject}</h1>
      <dl className="mt-3 space-y-1 text-[13px]">
        <div>
          <dt className="inline text-muted">Kind </dt>
          <dd className="inline">{message.kind}</dd>
        </div>
        <div>
          <dt className="inline text-muted">To </dt>
          <dd className="inline">{message.to}</dd>
        </div>
        <div>
          <dt className="inline text-muted">Status </dt>
          <dd className={`inline ${message.status === "failed" ? "text-danger" : message.status === "sent" ? "text-accent" : "text-muted"}`}>
            {status}
          </dd>
        </div>
        <div>
          <dt className="inline text-muted">When </dt>
          <dd className="num inline">{message.when} PKT</dd>
        </div>
        {message.leadId ? (
          <div>
            <dt className="inline text-muted">Lead </dt>
            <dd className="inline">
              <Link href={`/app/leads/${message.leadId}`} className="underline">
                {message.leadNo} {message.leadName}
              </Link>
            </dd>
          </div>
        ) : null}
        {message.error ? (
          <div>
            <dt className="inline text-danger">Error </dt>
            <dd className="inline text-danger">{message.error}</dd>
          </div>
        ) : null}
      </dl>
      <iframe
        title="Message preview"
        className="mt-4 h-[480px] w-full rounded-lg border border-line bg-white"
        sandbox=""
        srcDoc={message.html}
      />
    </div>
  );
}
