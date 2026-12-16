export type SheetMode = "google" | "webhook" | "in_app";
export type EmailMode = "resend" | "smtp" | "logged";
export type StepMode = SheetMode | EmailMode | null;

export type IntegrationState = {
  mode: SheetMode | EmailMode;
  label: string;
  connected: boolean;
};

function has(name: string): boolean {
  return Boolean(process.env[name]?.trim());
}

export function sheetIntegration(): IntegrationState & { mode: SheetMode } {
  if (process.env.SIMULATE_SHEET_FAILURE === "1") {
    return {
      mode: "in_app",
      connected: false,
      label: "Sheet writes are set to fail (SIMULATE_SHEET_FAILURE). Retry after unsetting it.",
    };
  }
  if (has("GOOGLE_SHEET_ID") && has("GOOGLE_SERVICE_ACCOUNT_EMAIL") && has("GOOGLE_PRIVATE_KEY")) {
    return {
      mode: "google",
      connected: true,
      label: "Connected to Google Sheets",
    };
  }
  if (has("SHEETS_WEBHOOK_URL")) {
    return {
      mode: "webhook",
      connected: true,
      label: "Connected via a sheet webhook",
    };
  }
  return {
    mode: "in_app",
    connected: false,
    label: "Not connected — using the in-app sheet",
  };
}

export function emailIntegration(): IntegrationState & { mode: EmailMode } {
  if (has("RESEND_API_KEY") && has("EMAIL_FROM")) {
    return {
      mode: "resend",
      connected: true,
      label: "Sending with Resend",
    };
  }
  if (has("SMTP_HOST") && has("EMAIL_FROM")) {
    return {
      mode: "smtp",
      connected: true,
      label: "Sending with SMTP",
    };
  }
  return {
    mode: "logged",
    connected: false,
    label: "Not connected — notifications are logged in Outbox",
  };
}

export function googleSheetUrl(): string | null {
  const id = process.env.GOOGLE_SHEET_ID?.trim();
  if (!id) return null;
  return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(id)}`;
}
