import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { firstParam } from "@/lib/notices";
import { openRequest } from "@/lib/request";
import { listActivity } from "@/server/queries";

export default async function ActivityPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  await openRequest();
  const page = Math.max(1, Number(firstParam(params.page)) || 1);
  const data = await listActivity(page);
  return (
    <>
      <PageHeader title="Activity" />
      <div className="panel">
        {data.rows.length === 0 ? (
          <p className="px-3 py-8 text-[13px] text-muted">No activity yet. Enquiries and logged calls show up here.</p>
        ) : (
          <ul className="divide-y divide-line">
            {data.rows.map((item) => (
              <li key={item.id} className="px-3 py-2">
                <p className="text-[12px] text-muted">
                  {item.typeLabel} · {item.actor} · <span className="num">{item.when}</span>
                </p>
                <p className="text-[13px]">{item.summary}</p>
                {item.leadId ? (
                  <Link href={`/app/leads/${item.leadId}`} className="text-[12px] text-accent">
                    {item.leadNo} {item.leadName}
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="mt-3 flex justify-end gap-3 text-[13px]">
        {data.page > 1 ? <Link href={`/app/activity?page=${data.page - 1}`}>Previous</Link> : null}
        <span className="num text-muted">
          {data.page} / {data.pages}
        </span>
        {data.page < data.pages ? <Link href={`/app/activity?page=${data.page + 1}`}>Next</Link> : null}
      </p>
    </>
  );
}
