import { DEFAULT_NOTIFY_EMAIL, DEFAULT_SERVICES, type WorkflowStepName } from "@/lib/constants";
import { DuplicateKeyError } from "@/lib/errors";
import { needsWorkflow } from "@/server/engine";
import type {
  Activity,
  AppSettings,
  AutomationRun,
  Deps,
  EmailAdapter,
  FollowUp,
  Lead,
  LeadPatch,
  NewFollowUp,
  NewLead,
  OutboxMessage,
  SheetAdapter,
  SheetUpsertInput,
  StaffUser,
  WorkflowStep,
} from "@/server/domain";

function copyLead(lead: Lead): Lead {
  return {
    ...lead,
    workflow: {
      saved: { ...lead.workflow.saved },
      sheet: { ...lead.workflow.sheet },
      notification: { ...lead.workflow.notification },
      confirmation: { ...lead.workflow.confirmation },
      followUp: { ...lead.workflow.followUp },
    },
  };
}

export type Memory = {
  deps: Deps;
  leads: Lead[];
  followUps: FollowUp[];
  activities: Activity[];
  outbox: OutboxMessage[];
  runs: AutomationRun[];
  sheetRows: Map<string, { values: SheetUpsertInput["values"]; rowNumber: number }>;
  sheetCalls: () => number;
  failSheet: (times: number) => void;
};

export function createMemory(options?: {
  now?: Date;
  settings?: Partial<AppSettings>;
  users?: StaffUser[];
  emailMode?: EmailAdapter["mode"];
}): Memory {
  const leads: Lead[] = [];
  const followUps: FollowUp[] = [];
  const activities: Activity[] = [];
  const outbox: OutboxMessage[] = [];
  const runs: AutomationRun[] = [];
  const sheetRows = new Map<string, { values: SheetUpsertInput["values"]; rowNumber: number }>();
  let sheetCalls = 0;
  let sheetFailures = 0;
  let seq = 1041;
  let ids = 0;
  const nextId = (prefix: string) => {
    ids += 1;
    return `${prefix}-${ids}`;
  };
  const users = options?.users ?? [
    { id: "user-sara", name: "Sara Khan", email: "sara@northline.demo", role: "sales" },
    { id: "user-hina", name: "Hina Merchant", email: "admin@northline.demo", role: "admin" },
    { id: "user-omar", name: "Omar Farooq", email: "viewer@northline.demo", role: "viewer" },
  ];
  const settings: AppSettings = {
    defaultOwnerId: "user-sara",
    firstFollowUpBusinessDays: 1,
    notifyEmails: [DEFAULT_NOTIFY_EMAIL],
    services: [...DEFAULT_SERVICES],
    ...options?.settings,
  };
  const now = () => options?.now ?? new Date();

  const deps: Deps = {
    now,
    appUrl: "http://localhost:3000",
    users: {
      async findById(id) {
        return users.find((user) => user.id === id) ?? null;
      },
    },
    settings: {
      async get() {
        return settings;
      },
    },
    rateLimit: {
      async allow(key, limit, windowMs, at) {
        const bucket = hits.get(key) ?? [];
        const fresh = bucket.filter((hit) => at.getTime() - hit < windowMs);
        if (fresh.length >= limit) {
          hits.set(key, fresh);
          return false;
        }
        fresh.push(at.getTime());
        hits.set(key, fresh);
        return true;
      },
    },
    leads: {
      async findById(id) {
        const lead = leads.find((item) => item.id === id);
        return lead ? copyLead(lead) : null;
      },
      async findByIdempotencyKey(key) {
        const lead = leads.find((item) => item.idempotencyKey === key);
        return lead ? copyLead(lead) : null;
      },
      async findOriginalByEmail(email, since) {
        const matches = leads
          .filter(
            (item) =>
              item.email === email.toLowerCase() &&
              !item.spam &&
              item.createdAt.getTime() >= since.getTime(),
          )
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
        return matches[0] ? copyLead(matches[0]) : null;
      },
      async insert(input: NewLead) {
        if (leads.some((item) => item.idempotencyKey === input.idempotencyKey)) {
          throw new DuplicateKeyError();
        }
        seq += 1;
        const lead: Lead = {
          ...input,
          email: input.email.toLowerCase(),
          id: nextId("lead"),
          leadNo: `NL-${seq}`,
          createdAt: now(),
          updatedAt: now(),
          workflow: {
            saved: { ...input.workflow.saved },
            sheet: { ...input.workflow.sheet },
            notification: { ...input.workflow.notification },
            confirmation: { ...input.workflow.confirmation },
            followUp: { ...input.workflow.followUp },
          },
        };
        leads.push(lead);
        return copyLead(lead);
      },
      async patch(id, patch: LeadPatch) {
        const lead = leads.find((item) => item.id === id);
        if (!lead) throw new Error("Lead not found.");
        Object.assign(lead, patch, { updatedAt: now() });
        return copyLead(lead);
      },
      async setStep(id, step: WorkflowStepName, state: WorkflowStep) {
        const lead = leads.find((item) => item.id === id);
        if (!lead) throw new Error("Lead not found.");
        lead.workflow[step] = { ...state };
        lead.needsWorkflow = needsWorkflow(lead.workflow);
        lead.updatedAt = now();
        return copyLead(lead);
      },
      async listForRetry() {
        return leads.filter((lead) => !lead.spam && lead.needsWorkflow).map(copyLead);
      },
    },
    followUps: {
      async create(input: NewFollowUp) {
        if (input.dedupeKey) {
          const existing = followUps.find((item) => item.dedupeKey === input.dedupeKey);
          if (existing) return { ...existing };
        }
        const followUp: FollowUp = {
          ...input,
          id: nextId("fu"),
          status: "open",
          outcome: "",
          completedAt: null,
          createdAt: now(),
        };
        followUps.push(followUp);
        return { ...followUp };
      },
      async findByDedupeKey(key) {
        const found = followUps.find((item) => item.dedupeKey === key);
        return found ? { ...found } : null;
      },
      async findById(id) {
        const found = followUps.find((item) => item.id === id);
        return found ? { ...found } : null;
      },
      async listByLead(leadId) {
        return followUps.filter((item) => item.leadId === leadId).map((item) => ({ ...item }));
      },
      async markDone(id, outcome, at) {
        const found = followUps.find((item) => item.id === id);
        if (!found) throw new Error("Follow-up not found.");
        found.status = "done";
        found.outcome = outcome;
        found.completedAt = at;
        return { ...found };
      },
      async reschedule(id, dueAt) {
        const found = followUps.find((item) => item.id === id);
        if (!found) throw new Error("Follow-up not found.");
        found.dueAt = dueAt;
        found.status = "open";
        return { ...found };
      },
    },
    activities: {
      async add(input) {
        activities.push({ ...input, id: nextId("act"), meta: { ...input.meta } });
      },
    },
    outbox: {
      async findBySendKey(key) {
        const found = outbox.find((item) => item.sendKey === key);
        return found ? { ...found, to: [...found.to] } : null;
      },
      async save(input) {
        const existing = outbox.find((item) => item.sendKey === input.sendKey);
        if (existing && (existing.status === "sent" || existing.status === "logged")) {
          return { ...existing, to: [...existing.to] };
        }
        if (existing) {
          Object.assign(existing, input, { id: existing.id, createdAt: existing.createdAt });
          return { ...existing, to: [...existing.to] };
        }
        const message: OutboxMessage = {
          ...input,
          id: nextId("mail"),
          createdAt: input.createdAt ?? now(),
          to: [...input.to],
        };
        outbox.push(message);
        return { ...message, to: [...message.to] };
      },
    },
    runs: {
      async add(input) {
        runs.push({ ...input, id: nextId("run") });
      },
    },
    sheet: {
      mode: "in_app",
      async upsert(input: SheetUpsertInput) {
        sheetCalls += 1;
        if (sheetFailures > 0) {
          sheetFailures -= 1;
          throw new Error("Sheet timeout");
        }
        const existing = sheetRows.get(input.leadId);
        if (existing) {
          existing.values = input.values;
          return { externalRef: `local:${input.leadId}`, rowNumber: existing.rowNumber };
        }
        const rowNumber = sheetRows.size + 1;
        sheetRows.set(input.leadId, { values: input.values, rowNumber });
        return { externalRef: `local:${input.leadId}`, rowNumber };
      },
    } satisfies SheetAdapter,
    email: {
      mode: options?.emailMode ?? "logged",
      async send() {
        return { provider: options?.emailMode ?? "logged" };
      },
    },
  };

  const hits = new Map<string, number[]>();

  return {
    deps,
    leads,
    followUps,
    activities,
    outbox,
    runs,
    sheetRows,
    sheetCalls: () => sheetCalls,
    failSheet(times: number) {
      sheetFailures = times;
    },
  };
}
