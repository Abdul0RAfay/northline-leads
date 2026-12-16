import {
  SHEET_COLUMNS,
  type PipelineStatus,
  type SheetValues,
} from "@/lib/constants";
import { formatPktDateTime, sourceLabel, statusLabel } from "@/lib/format";

export function buildSheetValues(input: {
  receivedAt: Date;
  leadNo: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  service: string;
  budget: string;
  message: string;
  source: "website_form" | "manual";
  status: PipelineStatus;
  ownerName: string;
  nextFollowUpAt: Date | null;
}): SheetValues {
  return {
    "Received (PKT)": formatPktDateTime(input.receivedAt),
    "Lead ID": input.leadNo,
    Name: input.name,
    Email: input.email,
    Phone: input.phone,
    Company: input.company,
    Service: input.service,
    Budget: input.budget,
    Message: input.message.replace(/\s+/g, " ").trim(),
    Source: sourceLabel(input.source),
    Status: statusLabel(input.status),
    Owner: input.ownerName,
    "Next follow-up": input.nextFollowUpAt
      ? formatPktDateTime(input.nextFollowUpAt)
      : "",
  };
}

function csvCell(value: string): string {
  const cleaned = value.replace(/\r?\n/g, " ");
  const guarded = /^[=+\-@]/.test(cleaned) ? `'${cleaned}` : cleaned;
  return `"${guarded.replaceAll('"', '""')}"`;
}

export function toCsv(rows: SheetValues[]): string {
  const header = SHEET_COLUMNS.map(csvCell).join(",");
  const body = rows.map((row) =>
    SHEET_COLUMNS.map((column) => csvCell(row[column] ?? "")).join(","),
  );
  return `\uFEFF${[header, ...body].join("\r\n")}\r\n`;
}

export function toTsv(rows: SheetValues[]): string {
  const header = SHEET_COLUMNS.join("\t");
  const body = rows.map((row) =>
    SHEET_COLUMNS.map((column) =>
      (row[column] ?? "").replace(/[\t\r\n]+/g, " "),
    ).join("\t"),
  );
  return [header, ...body].join("\n");
}

export function sheetRowToValues(record: Record<string, string>): SheetValues {
  const values = {} as SheetValues;
  for (const column of SHEET_COLUMNS) {
    values[column] = record[column] ?? "";
  }
  return values;
}
