import type {
  PipelineStatus,
  SheetValues,
  SideStep,
  WorkflowStepName,
} from "@/lib/constants";
import type { EmailMode, SheetMode, StepMode } from "@/lib/integration";
import type { Actor } from "@/lib/permissions";

export type StepStatus = "pending" | "done" | "failed" | "skipped";

export type WorkflowStep = {
  status: StepStatus;
  mode: StepMode;
  attempts: number;
  lastError: string | null;
  lastTriedAt: Date | null;
  completedAt: Date | null;
  externalRef: string | null;
};

export type Workflow = Record<WorkflowStepName, WorkflowStep>;

export type Lead = {
  id: string;
  leadNo: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  service: string;
  budget: string;
  message: string;
  preferredContactTime: string;
  source: "website_form" | "manual";
  pipelineStatus: PipelineStatus;
  ownerId: string | null;
  nextFollowUpAt: Date | null;
  duplicateOfLeadId: string | null;
  spam: boolean;
  idempotencyKey: string;
  workflow: Workflow;
  sheetRow: number | null;
  needsWorkflow: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type NewLead = Omit<Lead, "id" | "leadNo" | "createdAt" | "updatedAt">;

export type LeadPatch = Partial<
  Pick<
    Lead,
    | "pipelineStatus"
    | "ownerId"
    | "nextFollowUpAt"
    | "sheetRow"
    | "name"
    | "email"
    | "phone"
    | "company"
    | "service"
    | "budget"
    | "message"
    | "preferredContactTime"
  >
>;

export type FollowUp = {
  id: string;
  leadId: string;
  title: string;
  type: "call" | "email" | "meeting" | "other";
  dueAt: Date;
  status: "open" | "done" | "cancelled";
  assignedTo: string | null;
  outcome: string;
  completedAt: Date | null;
  auto: boolean;
  dedupeKey: string | null;
  createdAt: Date;
};

export type NewFollowUp = Omit<FollowUp, "id" | "status" | "outcome" | "completedAt" | "createdAt">;

export type ActivityType =
  | "enquiry_received"
  | "call"
  | "email"
  | "meeting"
  | "note"
  | "stage_changed"
  | "owner_changed"
  | "follow_up_done"
  | "sheet_synced"
  | "notification_sent"
  | "step_failed"
  | "step_retried";

export type Activity = {
  id: string;
  leadId: string;
  actorId: string | null;
  type: ActivityType;
  summary: string;
  meta: Record<string, string>;
  createdAt: Date;
};

export type OutboxStatus = "sent" | "logged" | "failed";

export type OutboxMessage = {
  id: string;
  leadId: string;
  kind: "team_notification" | "visitor_confirmation";
  to: string[];
  subject: string;
  html: string;
  text: string;
  status: OutboxStatus;
  provider: string;
  error: string | null;
  sendKey: string;
  createdAt: Date;
};

export type AutomationRun = {
  id: string;
  leadId: string;
  step: WorkflowStepName;
  trigger: "submit" | "retry" | "cron" | "manual";
  result: "done" | "failed" | "skipped";
  mode: StepMode;
  durationMs: number;
  error: string | null;
  createdAt: Date;
};

export type AppSettings = {
  defaultOwnerId: string | null;
  firstFollowUpBusinessDays: number;
  notifyEmails: string[];
  services: string[];
};

export type StaffUser = {
  id: string;
  name: string;
  email: string;
  role: Actor["role"];
};

export type SheetUpsertInput = {
  leadId: string;
  leadNo: string;
  values: SheetValues;
};

export type SheetAdapter = {
  mode: SheetMode;
  upsert(input: SheetUpsertInput): Promise<{ externalRef: string; rowNumber: number | null }>;
};

export type OutboundEmail = {
  to: string[];
  subject: string;
  html: string;
  text: string;
};

export type EmailAdapter = {
  mode: EmailMode;
  send(message: OutboundEmail): Promise<{ provider: string; externalRef?: string }>;
};

export interface LeadRepo {
  findById(id: string): Promise<Lead | null>;
  findByIdempotencyKey(key: string): Promise<Lead | null>;
  findOriginalByEmail(email: string, since: Date): Promise<Lead | null>;
  insert(input: NewLead): Promise<Lead>;
  patch(id: string, patch: LeadPatch): Promise<Lead>;
  setStep(id: string, step: WorkflowStepName, state: WorkflowStep): Promise<Lead>;
  listForRetry(): Promise<Lead[]>;
}

export interface FollowUpRepo {
  create(input: NewFollowUp): Promise<FollowUp>;
  findByDedupeKey(key: string): Promise<FollowUp | null>;
  findById(id: string): Promise<FollowUp | null>;
  listByLead(leadId: string): Promise<FollowUp[]>;
  markDone(id: string, outcome: string, at: Date): Promise<FollowUp>;
  reschedule(id: string, dueAt: Date): Promise<FollowUp>;
}

export interface ActivityRepo {
  add(input: Omit<Activity, "id">): Promise<void>;
}

export interface OutboxRepo {
  findBySendKey(key: string): Promise<OutboxMessage | null>;
  save(input: Omit<OutboxMessage, "id" | "createdAt"> & { createdAt?: Date }): Promise<OutboxMessage>;
}

export interface RunRepo {
  add(input: Omit<AutomationRun, "id">): Promise<void>;
}

export interface UserRepo {
  findById(id: string): Promise<StaffUser | null>;
}

export interface SettingsRepo {
  get(): Promise<AppSettings>;
}

export interface RateLimitRepo {
  allow(key: string, limit: number, windowMs: number, now: Date): Promise<boolean>;
}

export type Deps = {
  leads: LeadRepo;
  followUps: FollowUpRepo;
  activities: ActivityRepo;
  outbox: OutboxRepo;
  runs: RunRepo;
  users: UserRepo;
  settings: SettingsRepo;
  rateLimit: RateLimitRepo;
  sheet: SheetAdapter;
  email: EmailAdapter;
  now: () => Date;
  appUrl: string;
};

export type Trigger = AutomationRun["trigger"];

export type RunOptions = {
  trigger: Trigger;
  forceStep?: SideStep;
  ignoreAttemptCap?: boolean;
};
