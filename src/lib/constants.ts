export const PIPELINE_STATUSES = [
  "new",
  "contacted",
  "qualified",
  "won",
  "lost",
] as const;

export type PipelineStatus = (typeof PIPELINE_STATUSES)[number];

export const BOARD_STATUSES = ["new", "contacted", "qualified", "won"] as const;

export const DEFAULT_SERVICES = [
  "Full home interior",
  "Kitchen and wardrobes",
  "Office fit-out",
  "Single room",
  "Other",
] as const;

export const BUDGETS = [
  "Under PKR 800k",
  "PKR 800k–1.5M",
  "PKR 1.5–2.5M",
  "PKR 2.5–4M",
  "PKR 4–7M",
  "PKR 7M and above",
  "Not sure yet",
] as const;

export const DEMO_PASSWORD = "Northline#2026";

export const DEMO_ACCOUNTS = [
  { email: "admin@northline.demo", role: "Admin", name: "Hina Merchant" },
  { email: "sara@northline.demo", role: "Sales", name: "Sara Khan" },
  { email: "viewer@northline.demo", role: "Viewer", name: "Omar Farooq" },
] as const;

export const STUDIO_PHONE = "021 3530 4410";
export const DEFAULT_NOTIFY_EMAIL = "studio@northline.demo";

export const SHEET_COLUMNS = [
  "Received (PKT)",
  "Lead ID",
  "Name",
  "Email",
  "Phone",
  "Company",
  "Service",
  "Budget",
  "Message",
  "Source",
  "Status",
  "Owner",
  "Next follow-up",
] as const;

export type SheetColumn = (typeof SHEET_COLUMNS)[number];
export type SheetValues = Record<SheetColumn, string>;

export const SIDE_STEPS = [
  "sheet",
  "notification",
  "confirmation",
  "followUp",
] as const;

export type SideStep = (typeof SIDE_STEPS)[number];
export type WorkflowStepName = "saved" | SideStep;

export const MAX_STEP_ATTEMPTS = 5;
export const RATE_LIMIT_PER_HOUR = 8;
export const SPAM_MIN_MS = 2000;
export const CRON_PENDING_GRACE_MS = 30_000;
export const EXTERNAL_TIMEOUT_MS = 8000;
