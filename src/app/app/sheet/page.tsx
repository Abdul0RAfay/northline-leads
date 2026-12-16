import Link from "next/link";
import { CopySheet } from "@/components/copy-sheet";
import { PageHeader } from "@/components/ui";
import { SHEET_COLUMNS } from "@/lib/constants";
import { toTsv } from "@/lib/sheet";
import { openRequest } from "@/lib/request";
import { listSheet } from "@/server/queries";

export default async function SheetPage() {
  await openRequest();
  const data = await listSheet();
  const tsv = toTsv(data.rows.map((row) => row.values));
  return (
    <>
      <PageHeader title="Sheet">
        <CopySheet text={tsv} />
        <a className="btn btn-secondary" href="/app/sheet/export">
          Download CSV
        </a>
        {data.sheetUrl ? (
          <a className="btn btn-secondary" href={data.sheetUrl} target="_blank" rel="noreferrer">
            Open Google Sheet
          </a>
        ) : null}
      </PageHeader>
      <p className="mb-3 text-[13px] text-muted">{data.integration.label}</p>
      {data.failed > 0 ? (
        <p className="mb-3 text-[13px] text-danger">
          {data.failed} sheet {data.failed === 1 ? "row is" : "rows are"} missing because the last
          write failed. Retry them from Automation.
        </p>
      ) : null}
      <div className="panel overflow-x-auto">
        {data.rows.length === 0 ? (
          <p className="px-3 py-8 text-[13px] text-muted">
            No rows yet. A row is written after an enquiry is saved.
          </p>
        ) : (
          <table className="grid-table sheet-table">
            <thead>
              <tr>
                <th>#</th>
                {SHEET_COLUMNS.map((column) => (
                  <th key={column}>{column}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row) => (
                <tr key={row.rowNumber}>
                  <td className="num text-muted">{row.rowNumber}</td>
                  {SHEET_COLUMNS.map((column) => (
                    <td key={column} title={row.values[column]}>
                      {row.values[column]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="mt-3 text-[12px] text-muted">
        This table is the stored sheet snapshot, not a live query of the lead list.{" "}
        <Link href="/app/automation">Automation</Link> shows which mode is writing it.
      </p>
    </>
  );
}
