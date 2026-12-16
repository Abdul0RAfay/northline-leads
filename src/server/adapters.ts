import crypto from "node:crypto";
import nodemailer from "nodemailer";
import { SHEET_COLUMNS, type SheetValues } from "@/lib/constants";
import { isMongoDuplicate } from "@/lib/errors";
import { emailIntegration, sheetIntegration } from "@/lib/integration";
import type { EmailAdapter, OutboundEmail, SheetAdapter, SheetUpsertInput } from "@/server/domain";
import { CounterModel, SheetRowModel } from "@/models";

async function writeLocal(input: SheetUpsertInput): Promise<{ externalRef: string; rowNumber: number }> {
  const existing = await SheetRowModel.findOne({ leadId: input.leadId });
  if (existing) {
    existing.values = input.values;
    existing.leadNo = input.leadNo;
    existing.markModified("values");
    await existing.save();
    return { externalRef: `local:${String(existing._id)}`, rowNumber: existing.rowNumber };
  }
  const counter = await CounterModel.findOneAndUpdate(
    { _id: "sheet" },
    { $inc: { seq: 1 } },
    { upsert: true, new: true },
  ).lean<{ seq: number } | null>();
  const rowNumber = counter?.seq ?? 1;
  try {
    const created = await SheetRowModel.create({
      leadId: input.leadId,
      leadNo: input.leadNo,
      rowNumber,
      values: input.values,
    });
    return { externalRef: `local:${String(created._id)}`, rowNumber };
  } catch (error) {
    if (!isMongoDuplicate(error)) throw error;
    const raced = await SheetRowModel.findOne({ leadId: input.leadId });
    if (!raced) throw error;
    raced.values = input.values;
    raced.leadNo = input.leadNo;
    raced.markModified("values");
    await raced.save();
    return { externalRef: `local:${String(raced._id)}`, rowNumber: raced.rowNumber };
  }
}

function privateKey(): string {
  return (process.env.GOOGLE_PRIVATE_KEY ?? "").replace(/\\n/g, "\n");
}

async function googleAccessToken(): Promise<string> {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL ?? "";
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      iss: email,
      scope: "https://www.googleapis.com/auth/spreadsheets",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  ).toString("base64url");
  const unsigned = `${header}.${payload}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(unsigned);
  signer.end();
  const assertion = `${unsigned}.${signer.sign(privateKey()).toString("base64url")}`;
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    throw new Error(`Google token request failed (${response.status})`);
  }
  const json = (await response.json()) as { access_token?: string };
  if (!json.access_token) throw new Error("Google token response had no access token");
  return json.access_token;
}

function sheetRange(tab: string, a1: string): string {
  return `'${tab.replaceAll("'", "''")}'!${a1}`;
}

function rowValues(values: SheetValues): string[] {
  return SHEET_COLUMNS.map((column) => values[column] ?? "");
}

async function upsertGoogle(
  input: SheetUpsertInput,
): Promise<{ externalRef: string; rowNumber: number | null }> {
  const spreadsheetId = process.env.GOOGLE_SHEET_ID ?? "";
  const tab = process.env.GOOGLE_SHEET_TAB?.trim() || "Leads";
  const token = await googleAccessToken();
  const headers = { Authorization: `Bearer ${token}` };
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values`;

  const headerRange = encodeURIComponent(sheetRange(tab, "A1:M1"));
  const headerResponse = await fetch(`${base}/${headerRange}`, {
    headers,
    signal: AbortSignal.timeout(8000),
  });
  if (!headerResponse.ok) throw new Error(`Google Sheets read failed (${headerResponse.status})`);
  const headerJson = (await headerResponse.json()) as { values?: string[][] };
  const headerRow = headerJson.values?.[0] ?? [];
  if (headerRow[0] !== SHEET_COLUMNS[0]) {
    const put = await fetch(
      `${base}/${headerRange}?valueInputOption=RAW`,
      {
        method: "PUT",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ values: [Array.from(SHEET_COLUMNS)] }),
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!put.ok) throw new Error(`Google Sheets header write failed (${put.status})`);
  }

  const idRange = encodeURIComponent(sheetRange(tab, "B:B"));
  const idResponse = await fetch(`${base}/${idRange}`, {
    headers,
    signal: AbortSignal.timeout(8000),
  });
  if (!idResponse.ok) throw new Error(`Google Sheets lookup failed (${idResponse.status})`);
  const idJson = (await idResponse.json()) as { values?: string[][] };
  const column = idJson.values ?? [];
  const found = column.findIndex((cell, index) => index > 0 && cell[0] === input.leadNo);
  const row = found === -1 ? null : found + 1;
  const values = [rowValues(input.values)];

  if (row) {
    const updateRange = encodeURIComponent(sheetRange(tab, `A${row}:M${row}`));
    const update = await fetch(`${base}/${updateRange}?valueInputOption=RAW`, {
      method: "PUT",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ values }),
      signal: AbortSignal.timeout(8000),
    });
    if (!update.ok) throw new Error(`Google Sheets update failed (${update.status})`);
    return { externalRef: `google:${spreadsheetId}:${row}`, rowNumber: row };
  }

  const appendRange = encodeURIComponent(sheetRange(tab, "A:M"));
  const append = await fetch(
    `${base}/${appendRange}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ values }),
      signal: AbortSignal.timeout(8000),
    },
  );
  if (!append.ok) throw new Error(`Google Sheets append failed (${append.status})`);
  const appendJson = (await append.json()) as {
    updates?: { updatedRange?: string };
  };
  const match = appendJson.updates?.updatedRange?.match(/!(?:[A-Z]+)(\d+)/);
  const appendedRow = match ? Number(match[1]) : null;
  return {
    externalRef: `google:${spreadsheetId}:${appendedRow ?? "new"}`,
    rowNumber: appendedRow,
  };
}

async function upsertWebhook(input: SheetUpsertInput): Promise<void> {
  const response = await fetch(process.env.SHEETS_WEBHOOK_URL ?? "", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      leadId: input.leadId,
      leadNo: input.leadNo,
      columns: SHEET_COLUMNS,
      values: input.values,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Sheet webhook failed (${response.status})`);
}

export function getSheetAdapter(): SheetAdapter {
  const state = sheetIntegration();
  return {
    mode: state.mode,
    async upsert(input) {
      if (process.env.SIMULATE_SHEET_FAILURE === "1") {
        throw new Error("Sheet timeout");
      }
      if (state.mode === "google") {
        const remote = await upsertGoogle(input);
        const local = await writeLocal(input);
        return { externalRef: remote.externalRef, rowNumber: remote.rowNumber ?? local.rowNumber };
      }
      if (state.mode === "webhook") {
        await upsertWebhook(input);
        const local = await writeLocal(input);
        return { externalRef: `webhook:${input.leadNo}`, rowNumber: local.rowNumber };
      }
      return writeLocal(input);
    },
  };
}

async function sendResend(message: OutboundEmail): Promise<{ provider: string; externalRef?: string }> {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM,
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    throw new Error(`Resend rejected the message (${response.status})`);
  }
  const json = (await response.json()) as { id?: string };
  return { provider: "resend", externalRef: json.id };
}

async function sendSmtp(message: OutboundEmail): Promise<{ provider: string; externalRef?: string }> {
  const port = Number(process.env.SMTP_PORT || 587);
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      : undefined,
    connectionTimeout: 8000,
    socketTimeout: 8000,
    greetingTimeout: 8000,
  });
  const info = await transport.sendMail({
    from: process.env.EMAIL_FROM,
    to: message.to.join(", "),
    subject: message.subject,
    html: message.html,
    text: message.text,
  });
  return { provider: "smtp", externalRef: info.messageId };
}

export function getEmailAdapter(): EmailAdapter {
  const state = emailIntegration();
  return {
    mode: state.mode,
    async send(message) {
      if (state.mode === "resend") return sendResend(message);
      if (state.mode === "smtp") return sendSmtp(message);
      return { provider: "logged" };
    },
  };
}
