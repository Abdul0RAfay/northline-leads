import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { PipelineBoard } from "@/components/board";
import { canWrite } from "@/lib/permissions";
import { requireUser } from "@/lib/session";
import { openRequest } from "@/lib/request";
import { getBoard } from "@/server/queries";
import { firstParam } from "@/lib/notices";

export default async function PipelinePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const now = await openRequest();
  const [user, board] = await Promise.all([requireUser(), getBoard(now)]);
  const showLost = firstParam(params.lost) === "1";
  return (
    <>
      <PageHeader title="Pipeline">
        <Link href={showLost ? "/app/pipeline" : "/app/pipeline?lost=1"} className="btn btn-secondary">
          {showLost ? "Hide lost" : `Lost (${board.counts.lost})`}
        </Link>
      </PageHeader>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_280px]">
        <PipelineBoard
          columns={board.columns}
          canWrite={canWrite(user.role)}
          showLost={showLost}
        />
        <aside className="panel">
          <h2 className="border-b border-line px-3 py-2 text-[13px] font-medium">Activity</h2>
          {board.activity.length === 0 ? (
            <p className="px-3 py-6 text-[13px] text-muted">Nothing logged yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {board.activity.map((item) => (
                <li key={item.id} className="px-3 py-2">
                  <p className="text-[12px] text-muted">
                    {item.typeLabel} · {item.when}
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
        </aside>
      </div>
    </>
  );
}
