import { DEFAULT_NOTIFY_EMAIL, DEFAULT_SERVICES, type WorkflowStepName } from "@/lib/constants";
import { AppError, DuplicateKeyError, isMongoDuplicate } from "@/lib/errors";
import { needsWorkflow } from "@/server/engine";
import type {
  Activity,
  AppSettings,
  AutomationRun,
  FollowUp,
  Lead,
  LeadPatch,
  NewFollowUp,
  NewLead,
  OutboxMessage,
  StaffUser,
  Workflow,
  WorkflowStep,
} from "@/server/domain";
import {
  ActivityModel,
  CounterModel,
  FollowUpModel,
  LeadModel,
  OutboxModel,
  RateLimitModel,
  RunModel,
  SettingsModel,
  UserModel,
} from "@/models";

function asId(value: unknown): string | null {
  if (!value) return null;
  return String(value);
}

function asDate(value: unknown): Date | null {
  if (!value) return null;
  return value instanceof Date ? value : new Date(String(value));
}

function asStep(value: unknown): WorkflowStep {
  const step = (value ?? {}) as Partial<WorkflowStep>;
  return {
    status: step.status ?? "pending",
    mode: step.mode ?? null,
    attempts: step.attempts ?? 0,
    lastError: step.lastError ?? null,
    lastTriedAt: asDate(step.lastTriedAt),
    completedAt: asDate(step.completedAt),
    externalRef: step.externalRef ?? null,
  };
}

function asWorkflow(value: unknown): Workflow {
  const workflow = (value ?? {}) as Partial<Record<WorkflowStepName, WorkflowStep>>;
  return {
    saved: asStep(workflow.saved),
    sheet: asStep(workflow.sheet),
    notification: asStep(workflow.notification),
    confirmation: asStep(workflow.confirmation),
    followUp: asStep(workflow.followUp),
  };
}

function toLead(doc: Record<string, unknown> & { _id: unknown }): Lead {
  return {
    id: String(doc._id),
    leadNo: String(doc.leadNo),
    name: String(doc.name),
    email: String(doc.email),
    phone: String(doc.phone ?? ""),
    company: String(doc.company ?? ""),
    service: String(doc.service),
    budget: String(doc.budget ?? ""),
    message: String(doc.message),
    preferredContactTime: String(doc.preferredContactTime ?? ""),
    source: doc.source === "manual" ? "manual" : "website_form",
    pipelineStatus: doc.pipelineStatus as Lead["pipelineStatus"],
    ownerId: asId(doc.ownerId),
    nextFollowUpAt: asDate(doc.nextFollowUpAt),
    duplicateOfLeadId: asId(doc.duplicateOfLeadId),
    spam: Boolean(doc.spam),
    idempotencyKey: String(doc.idempotencyKey),
    workflow: asWorkflow(doc.workflow),
    sheetRow: typeof doc.sheetRow === "number" ? doc.sheetRow : null,
    needsWorkflow: Boolean(doc.needsWorkflow),
    createdAt: asDate(doc.createdAt) ?? new Date(),
    updatedAt: asDate(doc.updatedAt) ?? new Date(),
  };
}

async function nextLeadNo(): Promise<string> {
  await CounterModel.updateOne(
    { _id: "lead" },
    { $setOnInsert: { seq: 1041 } },
    { upsert: true },
  );
  const doc = await CounterModel.findOneAndUpdate(
    { _id: "lead" },
    { $inc: { seq: 1 } },
    { new: true },
  ).lean<{ seq: number } | null>();
  return `NL-${doc?.seq ?? 1042}`;
}

async function touchWorkflowFlag(id: string): Promise<void> {
  const fresh = await LeadModel.findById(id).lean<{ workflow?: unknown } | null>();
  if (!fresh) return;
  await LeadModel.updateOne(
    { _id: id },
    { $set: { needsWorkflow: needsWorkflow(asWorkflow(fresh.workflow)) } },
  );
}

export const mongoLeads = {
  async findById(id: string): Promise<Lead | null> {
    if (!/^[a-f0-9]{24}$/i.test(id)) return null;
    const doc = await LeadModel.findById(id).lean();
    return doc ? toLead(doc as never) : null;
  },
  async findByIdempotencyKey(key: string): Promise<Lead | null> {
    const doc = await LeadModel.findOne({ idempotencyKey: key }).lean();
    return doc ? toLead(doc as never) : null;
  },
  async findOriginalByEmail(email: string, since: Date): Promise<Lead | null> {
    const doc = await LeadModel.findOne({
      email: email.toLowerCase(),
      spam: false,
      createdAt: { $gte: since },
    })
      .sort({ createdAt: 1 })
      .lean();
    return doc ? toLead(doc as never) : null;
  },
  async insert(input: NewLead): Promise<Lead> {
    const leadNo = await nextLeadNo();
    try {
      const doc = await LeadModel.create({ ...input, leadNo });
      return toLead(doc.toObject() as never);
    } catch (error) {
      if (isMongoDuplicate(error)) throw new DuplicateKeyError();
      throw error;
    }
  },
  async patch(id: string, patch: LeadPatch): Promise<Lead> {
    const doc = await LeadModel.findByIdAndUpdate(
      id,
      { $set: patch },
      { new: true },
    ).lean();
    if (!doc) throw new AppError("Lead not found.");
    return toLead(doc as never);
  },
  async setStep(id: string, step: WorkflowStepName, state: WorkflowStep): Promise<Lead> {
    const doc = await LeadModel.findByIdAndUpdate(
      id,
      { $set: { [`workflow.${step}`]: state } },
      { new: true },
    ).lean();
    if (!doc) throw new AppError("Lead not found.");
    await touchWorkflowFlag(id);
    const fresh = await LeadModel.findById(id).lean();
    if (!fresh) throw new AppError("Lead not found.");
    return toLead(fresh as never);
  },
  async listForRetry(): Promise<Lead[]> {
    const docs = await LeadModel.find({ spam: false, needsWorkflow: true })
      .sort({ updatedAt: 1 })
      .limit(50)
      .lean();
    return docs.map((doc) => toLead(doc as never));
  },
};

function toFollowUp(doc: Record<string, unknown> & { _id: unknown }): FollowUp {
  return {
    id: String(doc._id),
    leadId: String(doc.leadId),
    title: String(doc.title),
    type: doc.type as FollowUp["type"],
    dueAt: asDate(doc.dueAt) ?? new Date(),
    status: doc.status as FollowUp["status"],
    assignedTo: asId(doc.assignedTo),
    outcome: String(doc.outcome ?? ""),
    completedAt: asDate(doc.completedAt),
    auto: Boolean(doc.auto),
    dedupeKey: doc.dedupeKey ? String(doc.dedupeKey) : null,
    createdAt: asDate(doc.createdAt) ?? new Date(),
  };
}

export const mongoFollowUps = {
  async create(input: NewFollowUp): Promise<FollowUp> {
    if (input.dedupeKey) {
      const existing = await FollowUpModel.findOne({ dedupeKey: input.dedupeKey }).lean();
      if (existing) return toFollowUp(existing as never);
    }
    const payload: Record<string, unknown> = { ...input, status: "open", outcome: "" };
    if (!input.dedupeKey) delete payload.dedupeKey;
    try {
      const doc = await FollowUpModel.create(payload);
      return toFollowUp(doc.toObject() as never);
    } catch (error) {
      if (isMongoDuplicate(error) && input.dedupeKey) {
        const existing = await FollowUpModel.findOne({ dedupeKey: input.dedupeKey }).lean();
        if (existing) return toFollowUp(existing as never);
      }
      throw error;
    }
  },
  async findByDedupeKey(key: string): Promise<FollowUp | null> {
    const doc = await FollowUpModel.findOne({ dedupeKey: key }).lean();
    return doc ? toFollowUp(doc as never) : null;
  },
  async findById(id: string): Promise<FollowUp | null> {
    if (!/^[a-f0-9]{24}$/i.test(id)) return null;
    const doc = await FollowUpModel.findById(id).lean();
    return doc ? toFollowUp(doc as never) : null;
  },
  async listByLead(leadId: string): Promise<FollowUp[]> {
    const docs = await FollowUpModel.find({ leadId }).sort({ dueAt: 1 }).lean();
    return docs.map((doc) => toFollowUp(doc as never));
  },
  async markDone(id: string, outcome: string, at: Date): Promise<FollowUp> {
    const doc = await FollowUpModel.findByIdAndUpdate(
      id,
      { $set: { status: "done", outcome, completedAt: at } },
      { new: true },
    ).lean();
    if (!doc) throw new AppError("Follow-up not found.");
    return toFollowUp(doc as never);
  },
  async reschedule(id: string, dueAt: Date): Promise<FollowUp> {
    const doc = await FollowUpModel.findByIdAndUpdate(
      id,
      { $set: { dueAt, status: "open" } },
      { new: true },
    ).lean();
    if (!doc) throw new AppError("Follow-up not found.");
    return toFollowUp(doc as never);
  },
};

export const mongoActivities = {
  async add(input: Omit<Activity, "id">): Promise<void> {
    await ActivityModel.create(input);
  },
};

function toOutbox(doc: Record<string, unknown> & { _id: unknown }): OutboxMessage {
  return {
    id: String(doc._id),
    leadId: String(doc.leadId),
    kind: doc.kind as OutboxMessage["kind"],
    to: Array.isArray(doc.to) ? doc.to.map(String) : [],
    subject: String(doc.subject),
    html: String(doc.html),
    text: String(doc.text),
    status: doc.status as OutboxMessage["status"],
    provider: String(doc.provider),
    error: doc.error ? String(doc.error) : null,
    sendKey: String(doc.sendKey),
    createdAt: asDate(doc.createdAt) ?? new Date(),
  };
}

export const mongoOutbox = {
  async findBySendKey(key: string): Promise<OutboxMessage | null> {
    const doc = await OutboxModel.findOne({ sendKey: key }).lean();
    return doc ? toOutbox(doc as never) : null;
  },
  async save(
    input: Omit<OutboxMessage, "id" | "createdAt"> & { createdAt?: Date },
  ): Promise<OutboxMessage> {
    const existing = await OutboxModel.findOne({ sendKey: input.sendKey });
    if (existing && (existing.status === "sent" || existing.status === "logged")) {
      return toOutbox(existing.toObject() as never);
    }
    if (existing) {
      existing.set({
        to: input.to,
        subject: input.subject,
        html: input.html,
        text: input.text,
        status: input.status,
        provider: input.provider,
        error: input.error,
      });
      await existing.save();
      return toOutbox(existing.toObject() as never);
    }
    try {
      const doc = await OutboxModel.create(input);
      return toOutbox(doc.toObject() as never);
    } catch (error) {
      if (isMongoDuplicate(error)) {
        const raced = await OutboxModel.findOne({ sendKey: input.sendKey }).lean();
        if (raced) return toOutbox(raced as never);
      }
      throw error;
    }
  },
};

export const mongoRuns = {
  async add(input: Omit<AutomationRun, "id">): Promise<void> {
    await RunModel.create(input);
  },
};

export const mongoUsers = {
  async findById(id: string): Promise<StaffUser | null> {
    if (!/^[a-f0-9]{24}$/i.test(id)) return null;
    const doc = await UserModel.findById(id).lean<{
      _id: unknown;
      name: string;
      email: string;
      role: StaffUser["role"];
      active?: boolean;
    } | null>();
    if (!doc || doc.active === false) return null;
    return { id: String(doc._id), name: doc.name, email: doc.email, role: doc.role };
  },
};

export const mongoSettings = {
  async get(): Promise<AppSettings> {
    const doc = await SettingsModel.findById("singleton").lean<{
      defaultOwnerId?: unknown;
      firstFollowUpBusinessDays?: number;
      notifyEmails?: string[];
      services?: string[];
    } | null>();
    if (!doc) {
      return {
        defaultOwnerId: null,
        firstFollowUpBusinessDays: 1,
        notifyEmails: [DEFAULT_NOTIFY_EMAIL],
        services: [...DEFAULT_SERVICES],
      };
    }
    return {
      defaultOwnerId: asId(doc.defaultOwnerId),
      firstFollowUpBusinessDays: doc.firstFollowUpBusinessDays || 1,
      notifyEmails: doc.notifyEmails?.length ? doc.notifyEmails : [DEFAULT_NOTIFY_EMAIL],
      services: doc.services?.length ? doc.services : [...DEFAULT_SERVICES],
    };
  },
};

export const mongoRateLimit = {
  async allow(key: string, limit: number, windowMs: number, now: Date): Promise<boolean> {
    const doc = await RateLimitModel.findOne({ key }).lean<{ hits?: Date[] } | null>();
    const cutoff = now.getTime() - windowMs;
    const hits = (doc?.hits ?? [])
      .map((hit) => new Date(hit))
      .filter((hit) => hit.getTime() > cutoff);
    if (hits.length >= limit) return false;
    hits.push(now);
    await RateLimitModel.updateOne({ key }, { $set: { hits } }, { upsert: true });
    return true;
  },
};
