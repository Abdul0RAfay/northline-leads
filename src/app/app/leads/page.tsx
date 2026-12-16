import Link from "next/link";
import { PageHeader, StageDot } from "@/components/ui";
import { PIPELINE_STATUSES } from "@/lib/constants";
import { statusLabel } from "@/lib/format";
import { firstParam } from "@/lib/notices";
import { canWrite } from "@/lib/permissions";
import { requireUser } from "@/lib/session";
import { openRequest } from "@/lib/request";
import { listLeads } from "@/server/queries";

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const query = {
    q: firstParam(params.q),
    stage: firstParam(params.stage),
    owner: firstParam(params.owner),
    source: firstParam(params.source),
    follow: firstParam(params.follow),
    spam: firstParam(params.spam),
    sort: firstParam(params.sort),
    dir: firstParam(params.dir),
    page: firstParam(params.page),
  };
  const now = await openRequest();
  const [user, data] = await Promise.all([requireUser(), listLeads(query, now)]);
  const page = data.page;
  return (
    <>
      <PageHeader title="Leads">
        {canWrite(user.role) ? (
          <Link href="/app/leads/new" className="btn btn-primary">
            Add lead
          </Link>
        ) : null}
      </PageHeader>
      <form className="mb-3 grid gap-2 sm:grid-cols-3 lg:grid-cols-6" method="get">
        <input className="control" name="q" defaultValue={query.q} placeholder="Name, email, company, ID" />
        <select className="control" name="stage" defaultValue={query.stage}>
          <option value="">All stages</option>
          {PIPELINE_STATUSES.map((status) => (
            <option key={status} value={status}>
              {statusLabel(status)}
            </option>
          ))}
        </select>
        <select className="control" name="owner" defaultValue={query.owner}>
          <option value="">All owners</option>
          <option value="none">Unassigned</option>
          {data.owners.map((owner) => (
            <option key={owner.id} value={owner.id}>
              {owner.name}
            </option>
          ))}
        </select>
        <select className="control" name="source" defaultValue={query.source}>
          <option value="">All sources</option>
          <option value="website_form">Website form</option>
          <option value="manual">Manual</option>
        </select>
        <select className="control" name="follow" defaultValue={query.follow}>
          <option value="">Any follow-up</option>
          <option value="overdue">Overdue</option>
          <option value="today">Due today</option>
          <option value="any">Has a follow-up</option>
          <option value="none">No follow-up</option>
        </select>
        <div className="flex gap-2">
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" name="spam" value="1" defaultChecked={query.spam === "1"} />
            Spam
          </label>
          <button className="btn btn-secondary" type="submit">
            Filter
          </button>
        </div>
      </form>
      <div className="panel overflow-x-auto">
        {data.rows.length === 0 ? (
          <p className="px-3 py-8 text-[13px] text-muted">No leads match these filters.</p>
        ) : (
          <table className="grid-table">
            <thead>
              <tr>
                <th>
                  <Sort href={sortHref(query, "createdAt")} label="Received" />
                </th>
                <th>Lead</th>
                <th>
                  <Sort href={sortHref(query, "name")} label="Name" />
                </th>
                <th>Company</th>
                <th>Service</th>
                <th>Stage</th>
                <th>Owner</th>
                <th>
                  <Sort href={sortHref(query, "follow")} label="Follow-up" />
                </th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((lead) => (
                <tr key={lead.id}>
                  <td className="num text-muted">{lead.received}</td>
                  <td className="num">
                    <Link href={`/app/leads/${lead.id}`} className="underline decoration-line underline-offset-2">
                      {lead.leadNo}
                    </Link>
                  </td>
                  <td>
                    <Link href={`/app/leads/${lead.id}`}>{lead.name}</Link>
                    {lead.spam ? <span className="ml-2 text-[12px] text-danger">Spam</span> : null}
                    <p className="text-[12px] text-muted">{lead.email}</p>
                  </td>
                  <td>{lead.company}</td>
                  <td className="text-muted">{lead.service}</td>
                  <td>
                    <span className="inline-flex items-center gap-1.5">
                      <StageDot status={lead.status} />
                      {lead.statusLabel}
                    </span>
                  </td>
                  <td>{lead.owner}</td>
                  <td className={lead.overdue ? "text-danger" : "text-muted"}>
                    {lead.followUp || "—"}
                    {lead.overdue ? " overdue" : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="mt-3 flex items-center justify-between text-[13px] text-muted">
        <span className="num">{data.total} leads</span>
        <span className="flex gap-3">
          {page > 1 ? <Link href={pageHref(query, page - 1)}>Previous</Link> : null}
          <span className="num">
            {page} / {data.pages}
          </span>
          {page < data.pages ? <Link href={pageHref(query, page + 1)}>Next</Link> : null}
        </span>
      </p>
    </>
  );
}

function sortHref(query: Record<string, string>, sort: string) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value && key !== "page" && key !== "sort" && key !== "dir") params.set(key, value);
  }
  const current = query.sort || "createdAt";
  const currentDir = query.dir === "asc" ? "asc" : "desc";
  const dir = current === sort && currentDir === "desc" ? "asc" : "desc";
  if (sort !== "createdAt") params.set("sort", sort);
  if (!(sort === "createdAt" && dir === "desc")) params.set("dir", dir);
  const text = params.toString();
  return text ? `/app/leads?${text}` : "/app/leads";
}

function pageHref(query: Record<string, string>, page: number) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value && key !== "page") params.set(key, value);
  }
  params.set("page", String(page));
  return `/app/leads?${params.toString()}`;
}

function Sort({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="underline decoration-line underline-offset-2">
      {label}
    </Link>
  );
}
