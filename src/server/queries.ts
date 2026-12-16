import { connectDB } from "@/lib/db";
import {
  BOARD_STATUSES,
  DEFAULT_SERVICES,
  PIPELINE_STATUSES,
  SIDE_STEPS,
  type PipelineStatus,
  type SheetValues,
  type WorkflowStepName,
} from "@/lib/constants";
import { isSamePktDay, startOfPktDay } from "@/lib/business-days";
import { emailIntegration, googleSheetUrl, sheetIntegration } from "@/lib/integration";
import {
  activityTypeLabel,
  checklistLabel,
} from "@/lib/checklist";
import {
  formatPktDateTime,
  formatPktDay,
  formatPktDayTime,
  initials,
  isOverdue,
  sourceLabel,
  statusLabel,
  stepLabel,
} from "@/lib/format";
import { sheetRowToValues } from "@/lib/sheet";
import { mongoSettings } from "@/server/mongo";
import type { Workflow } from "@/server/domain";
import {
  ActivityModel,
  FollowUpModel,
  LeadModel,
  OutboxModel,
  RunModel,
  SheetRowModel,
  UserModel,
} from "@/models";

async function ready() {
  await connectDB();
}

type UserLite = { _id: unknown; name: string; email: string; role: "admin" | "sales" | "viewer" };

async function loadUsers(): Promise<Map<string, UserLite>> {
  const users = await UserModel.find().select("name email role active").lean<UserLite[]>();
  return new Map(users.map((user) => [String(user._id), user]));
}

function ownerName(map: Map<string, UserLite>, id: unknown): string {
  if (!id) return "";
  return map.get(String(id))?.name ?? "";
}

export async function getPublicServices(): Promise<string[]> {
  if (!process.env.MONGODB_URI) return [...DEFAULT_SERVICES];
  try {
    await ready();
    const settings = await mongoSettings.get();
    return settings.services.length ? settings.services : [...DEFAULT_SERVICES];
  } catch {
    return [...DEFAULT_SERVICES];
  }
}

export async function getDashboard(now: Date) {
  await ready();
  const start = startOfPktDay(now);
  const [byStage, newToday, recent, openFollowUps, failedSheet, failedNotify, failedConfirm, failedFollow] =
    await Promise.all([
      LeadModel.aggregate<{ _id: PipelineStatus; n: number }>([
        { $match: { spam: false } },
        { $group: { _id: "$pipelineStatus", n: { $sum: 1 } } },
      ]),
      LeadModel.countDocuments({ spam: false, createdAt: { $gte: start } }),
      LeadModel.find({ spam: false })
        .sort({ createdAt: -1 })
        .limit(8)
        .select("leadNo name service pipelineStatus createdAt")
        .lean<
          {
            _id: unknown;
            leadNo: string;
            name: string;
            service: string;
            pipelineStatus: PipelineStatus;
            createdAt: Date;
          }[]
        >(),
      FollowUpModel.find({ status: "open" }).select("dueAt").lean<{ dueAt: Date }[]>(),
      LeadModel.countDocuments({ spam: false, "workflow.sheet.status": "failed" }),
      LeadModel.countDocuments({ spam: false, "workflow.notification.status": "failed" }),
      LeadModel.countDocuments({ spam: false, "workflow.confirmation.status": "failed" }),
      LeadModel.countDocuments({ spam: false, "workflow.followUp.status": "failed" }),
    ]);
  const stages = Object.fromEntries(PIPELINE_STATUSES.map((status) => [status, 0])) as Record<
    PipelineStatus,
    number
  >;
  for (const row of byStage) {
    if (row._id in stages) stages[row._id] = row.n;
  }
  const dueToday = openFollowUps.filter((item) => isSamePktDay(item.dueAt, now)).length;
  const overdue = openFollowUps.filter((item) => item.dueAt.getTime() < now.getTime()).length;
  return {
    stages,
    newToday,
    dueToday,
    overdue,
    failedSteps: failedSheet + failedNotify + failedConfirm + failedFollow,
    recent: recent.map((lead) => ({
      id: String(lead._id),
      leadNo: lead.leadNo,
      name: lead.name,
      service: lead.service,
      status: lead.pipelineStatus,
      statusLabel: statusLabel(lead.pipelineStatus),
      when: formatPktDayTime(lead.createdAt),
    })),
  };
}

export type BoardCard = {
  id: string;
  leadNo: string;
  name: string;
  subtitle: string;
  budget: string;
  ownerInitials: string;
  followUpLabel: string | null;
  overdue: boolean;
  sourceLabel: string;
  status: PipelineStatus;
};

export async function getBoard(now: Date) {
  await ready();
  const [leads, activities, users] = await Promise.all([
    LeadModel.find({ spam: false, pipelineStatus: { $in: PIPELINE_STATUSES } })
      .sort({ createdAt: -1 })
      .select(
        "leadNo name company service budget pipelineStatus ownerId nextFollowUpAt source",
      )
      .lean<
        {
          _id: unknown;
          leadNo: string;
          name: string;
          company: string;
          service: string;
          budget: string;
          pipelineStatus: PipelineStatus;
          ownerId: unknown;
          nextFollowUpAt: Date | null;
          source: "website_form" | "manual";
        }[]
      >(),
    ActivityModel.find().sort({ createdAt: -1 }).limit(12).lean<
      {
        _id: unknown;
        leadId: unknown;
        actorId: unknown;
        type: string;
        summary: string;
        meta?: Record<string, string>;
        createdAt: Date;
      }[]
    >(),
    loadUsers(),
  ]);
  const leadIds = [...new Set(activities.map((item) => String(item.leadId)))];
  const linked = await LeadModel.find({ _id: { $in: leadIds } })
    .select("leadNo name")
    .lean<{ _id: unknown; leadNo: string; name: string }[]>();
  const linkedMap = new Map(linked.map((lead) => [String(lead._id), lead]));
  const columns = Object.fromEntries(PIPELINE_STATUSES.map((status) => [status, [] as BoardCard[]])) as Record<
    PipelineStatus,
    BoardCard[]
  >;
  for (const lead of leads) {
    const name = ownerName(users, lead.ownerId);
    columns[lead.pipelineStatus].push({
      id: String(lead._id),
      leadNo: lead.leadNo,
      name: lead.name,
      subtitle: lead.company || lead.service,
      budget: lead.budget,
      ownerInitials: name ? initials(name) : "",
      followUpLabel: lead.nextFollowUpAt ? formatPktDay(lead.nextFollowUpAt) : null,
      overdue: lead.nextFollowUpAt ? isOverdue(lead.nextFollowUpAt, now) : false,
      sourceLabel: sourceLabel(lead.source),
      status: lead.pipelineStatus,
    });
  }
  return {
    columns,
    counts: Object.fromEntries(
      PIPELINE_STATUSES.map((status) => [status, columns[status].length]),
    ) as Record<PipelineStatus, number>,
    visible: BOARD_STATUSES,
    activity: activities.map((item) => {
      const lead = linkedMap.get(String(item.leadId));
      return {
        id: String(item._id),
        typeLabel: activityTypeLabel(item.type, item.meta ?? {}),
        summary: item.summary,
        when: formatPktDayTime(item.createdAt),
        actor: item.actorId ? ownerName(users, item.actorId) || "Staff" : "System",
        leadId: lead ? String(item.leadId) : "",
        leadName: lead?.name ?? "",
        leadNo: lead?.leadNo ?? "",
      };
    }),
  };
}

export async function listLeads(query: {
  q?: string;
  stage?: string;
  owner?: string;
  source?: string;
  follow?: string;
  spam?: string;
  sort?: string;
  dir?: string;
  page?: string;
}, now: Date) {
  await ready();
  const q = (query.q ?? "").trim();
  const stage = query.stage ?? "";
  const owner = query.owner ?? "";
  const source = query.source ?? "";
  const follow = query.follow ?? "";
  const includeSpam = query.spam === "1";
  const page = Math.max(1, Number(query.page) || 1);
  const limit = 20;
  const filter: Record<string, unknown> = {};
  if (!includeSpam) filter.spam = false;
  if (PIPELINE_STATUSES.includes(stage as PipelineStatus)) filter.pipelineStatus = stage;
  if (owner === "none") filter.ownerId = null;
  else if (/^[a-f0-9]{24}$/i.test(owner)) filter.ownerId = owner;
  if (source === "website_form" || source === "manual") filter.source = source;
  if (q) {
    const pattern = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [
      { name: pattern },
      { email: pattern },
      { company: pattern },
      { leadNo: pattern },
      { phone: pattern },
    ];
  }
  const start = startOfPktDay(now);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  if (follow === "overdue") filter.nextFollowUpAt = { $lt: now };
  if (follow === "today") filter.nextFollowUpAt = { $gte: start, $lt: end };
  if (follow === "none") filter.nextFollowUpAt = null;
  if (follow === "any") filter.nextFollowUpAt = { $ne: null };

  const sortField = query.sort === "name" ? "name" : query.sort === "follow" ? "nextFollowUpAt" : "createdAt";
  const direction = query.dir === "asc" ? 1 : -1;
  const [total, rows, users] = await Promise.all([
    LeadModel.countDocuments(filter),
    LeadModel.find(filter)
      .sort({ [sortField]: direction, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .select("leadNo name email company service pipelineStatus ownerId nextFollowUpAt source createdAt spam")
      .lean<
        {
          _id: unknown;
          leadNo: string;
          name: string;
          email: string;
          company: string;
          service: string;
          pipelineStatus: PipelineStatus;
          ownerId: unknown;
          nextFollowUpAt: Date | null;
          source: "website_form" | "manual";
          createdAt: Date;
          spam: boolean;
        }[]
      >(),
    loadUsers(),
  ]);
  return {
    total,
    page,
    pages: Math.max(1, Math.ceil(total / limit)),
    owners: [...users.entries()].map(([id, user]) => ({ id, name: user.name })),
    rows: rows.map((lead) => ({
      id: String(lead._id),
      leadNo: lead.leadNo,
      name: lead.name,
      email: lead.email,
      company: lead.company,
      service: lead.service,
      status: lead.pipelineStatus,
      statusLabel: statusLabel(lead.pipelineStatus),
      owner: ownerName(users, lead.ownerId) || "Unassigned",
      followUp: lead.nextFollowUpAt ? formatPktDay(lead.nextFollowUpAt) : "",
      overdue: lead.nextFollowUpAt ? isOverdue(lead.nextFollowUpAt, now) : false,
      source: sourceLabel(lead.source),
      received: formatPktDay(lead.createdAt),
      spam: lead.spam,
    })),
  };
}

export async function getLead(id: string, now: Date) {
  await ready();
  if (!/^[a-f0-9]{24}$/i.test(id)) return null;
  const doc = await LeadModel.findById(id).lean();
  if (!doc) return null;
  const lead = doc as unknown as {
    _id: unknown;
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
    ownerId: unknown;
    nextFollowUpAt: Date | null;
    duplicateOfLeadId: unknown;
    spam: boolean;
    workflow: Workflow;
    createdAt: Date;
  };
  const [users, followUps, activities, repeats, original, settings] = await Promise.all([
    loadUsers(),
    FollowUpModel.find({ leadId: id }).sort({ dueAt: 1 }).lean<
      {
        _id: unknown;
        title: string;
        type: string;
        dueAt: Date;
        status: string;
        assignedTo: unknown;
        outcome: string;
        auto: boolean;
      }[]
    >(),
    ActivityModel.find({ leadId: id }).sort({ createdAt: -1 }).limit(80).lean<
      {
        _id: unknown;
        actorId: unknown;
        type: string;
        summary: string;
        meta?: Record<string, string>;
        createdAt: Date;
      }[]
    >(),
    LeadModel.find({ duplicateOfLeadId: id }).sort({ createdAt: -1 }).select("leadNo name createdAt").lean<
      { _id: unknown; leadNo: string; name: string; createdAt: Date }[]
    >(),
    lead.duplicateOfLeadId
      ? LeadModel.findById(lead.duplicateOfLeadId).select("leadNo name").lean<{ _id: unknown; leadNo: string; name: string } | null>()
      : Promise.resolve(null),
    mongoSettings.get(),
  ]);
  const steps: WorkflowStepName[] = ["saved", "sheet", "notification", "confirmation", "followUp"];
  return {
    id: String(lead._id),
    leadNo: lead.leadNo,
    name: lead.name,
    email: lead.email,
    phone: lead.phone,
    company: lead.company,
    service: lead.service,
    budget: lead.budget,
    message: lead.message,
    preferredContactTime: lead.preferredContactTime,
    source: sourceLabel(lead.source),
    status: lead.pipelineStatus,
    statusLabel: statusLabel(lead.pipelineStatus),
    ownerId: lead.ownerId ? String(lead.ownerId) : "",
    owner: ownerName(users, lead.ownerId) || "Unassigned",
    spam: lead.spam,
    received: formatPktDateTime(lead.createdAt),
    services: settings.services,
    owners: [...users.entries()]
      .filter(([, user]) => user.role !== "viewer")
      .map(([userId, user]) => ({ id: userId, name: user.name })),
    repeats: repeats.map((item) => ({
      id: String(item._id),
      leadNo: item.leadNo,
      name: item.name,
      when: formatPktDay(item.createdAt),
    })),
    original: original
      ? { id: String(original._id), leadNo: original.leadNo, name: original.name }
      : null,
    checklist: steps.map((name) => {
      const step = lead.workflow[name];
      return {
        name,
        label: stepLabel(name),
        status: step.status,
        detail: checklistLabel(name, step),
        attempts: step.attempts,
        canRetry: name !== "saved" && (step.status === "failed" || step.status === "pending"),
      };
    }),
    followUps: followUps.map((item) => ({
      id: String(item._id),
      title: item.title,
      type: item.type,
      due: formatPktDayTime(item.dueAt),
      overdue: item.status === "open" && isOverdue(item.dueAt, now),
      status: item.status,
      assignee: ownerName(users, item.assignedTo) || "Unassigned",
      outcome: item.outcome,
    })),
    activity: activities.map((item) => ({
      id: String(item._id),
      typeLabel: activityTypeLabel(item.type, item.meta ?? {}),
      summary: item.summary,
      when: formatPktDayTime(item.createdAt),
      actor: item.actorId ? ownerName(users, item.actorId) || "Staff" : "System",
    })),
  };
}

export async function listFollowUps(now: Date) {
  await ready();
  const [items, users] = await Promise.all([
    FollowUpModel.find().sort({ dueAt: 1 }).limit(200).lean<
      {
        _id: unknown;
        leadId: unknown;
        title: string;
        type: string;
        dueAt: Date;
        status: "open" | "done" | "cancelled";
        assignedTo: unknown;
      }[]
    >(),
    loadUsers(),
  ]);
  const leads = await LeadModel.find({ _id: { $in: items.map((item) => item.leadId) } })
    .select("leadNo name")
    .lean<{ _id: unknown; leadNo: string; name: string }[]>();
  const leadMap = new Map(leads.map((lead) => [String(lead._id), lead]));
  const start = startOfPktDay(now).getTime();
  const end = start + 24 * 60 * 60 * 1000;
  const mapped = items.map((item) => {
    const lead = leadMap.get(String(item.leadId));
    return {
      id: String(item._id),
      title: item.title,
      type: item.type,
      due: formatPktDayTime(item.dueAt),
      dueAt: item.dueAt.getTime(),
      status: item.status,
      assignee: ownerName(users, item.assignedTo) || "Unassigned",
      overdue: item.status === "open" && item.dueAt.getTime() < now.getTime(),
      leadId: lead ? String(item.leadId) : "",
      leadNo: lead?.leadNo ?? "",
      leadName: lead?.name ?? "Removed lead",
    };
  });
  const open = mapped.filter((item) => item.status === "open");
  return {
    overdue: open.filter((item) => item.dueAt < now.getTime() && item.dueAt < start),
    today: open.filter((item) => item.dueAt >= start && item.dueAt < end),
    upcoming: open.filter((item) => item.dueAt >= end),
    done: mapped.filter((item) => item.status !== "open").slice(-30).reverse(),
  };
}

export async function listActivity(page = 1) {
  await ready();
  const limit = 40;
  const [total, items, users] = await Promise.all([
    ActivityModel.countDocuments(),
    ActivityModel.find()
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean<
        {
          _id: unknown;
          leadId: unknown;
          actorId: unknown;
          type: string;
          summary: string;
          meta?: Record<string, string>;
          createdAt: Date;
        }[]
      >(),
    loadUsers(),
  ]);
  const leads = await LeadModel.find({ _id: { $in: items.map((item) => item.leadId) } })
    .select("leadNo name")
    .lean<{ _id: unknown; leadNo: string; name: string }[]>();
  const leadMap = new Map(leads.map((lead) => [String(lead._id), lead]));
  return {
    page,
    pages: Math.max(1, Math.ceil(total / limit)),
    rows: items.map((item) => {
      const lead = leadMap.get(String(item.leadId));
      return {
        id: String(item._id),
        typeLabel: activityTypeLabel(item.type, item.meta ?? {}),
        summary: item.summary,
        when: formatPktDateTime(item.createdAt),
        actor: item.actorId ? ownerName(users, item.actorId) || "Staff" : "System",
        leadId: lead ? String(item.leadId) : "",
        leadNo: lead?.leadNo ?? "",
        leadName: lead?.name ?? "",
      };
    }),
  };
}

export async function listSheet() {
  await ready();
  const [rows, failed] = await Promise.all([
    SheetRowModel.find().sort({ rowNumber: 1 }).lean<
      { rowNumber: number; values: Record<string, string> }[]
    >(),
    LeadModel.countDocuments({ spam: false, "workflow.sheet.status": "failed" }),
  ]);
  const values: SheetValues[] = rows.map((row) => sheetRowToValues(row.values ?? {}));
  return {
    rows: rows.map((row, index) => ({
      rowNumber: row.rowNumber,
      values: values[index]!,
    })),
    failed,
    integration: sheetIntegration(),
    sheetUrl: googleSheetUrl(),
  };
}

export async function sheetCsv(): Promise<string> {
  const { rows } = await listSheet();
  const { toCsv } = await import("@/lib/sheet");
  return toCsv(rows.map((row) => row.values));
}

export async function listOutbox() {
  await ready();
  const rows = await OutboxModel.find().sort({ createdAt: -1 }).limit(80).lean<
    {
      _id: unknown;
      leadId: unknown;
      kind: string;
      to: string[];
      subject: string;
      status: "sent" | "logged" | "failed";
      createdAt: Date;
    }[]
  >();
  const leads = await LeadModel.find({ _id: { $in: rows.map((row) => row.leadId) } })
    .select("leadNo name")
    .lean<{ _id: unknown; leadNo: string; name: string }[]>();
  const leadMap = new Map(leads.map((lead) => [String(lead._id), lead]));
  return {
    integration: emailIntegration(),
    rows: rows.map((row) => {
      const lead = leadMap.get(String(row.leadId));
      return {
        id: String(row._id),
        kind: row.kind === "team_notification" ? "Team" : "Visitor",
        to: row.to.join(", "),
        subject: row.subject,
        status: row.status,
        when: formatPktDayTime(row.createdAt),
        leadId: lead ? String(row.leadId) : "",
        leadNo: lead?.leadNo ?? "",
      };
    }),
  };
}

export async function getOutboxMessage(id: string) {
  await ready();
  if (!/^[a-f0-9]{24}$/i.test(id)) return null;
  const doc = await OutboxModel.findById(id).lean<{
    _id: unknown;
    leadId: unknown;
    kind: string;
    to: string[];
    subject: string;
    html: string;
    text: string;
    status: "sent" | "logged" | "failed";
    provider: string;
    error: string | null;
    createdAt: Date;
  } | null>();
  if (!doc) return null;
  const lead = await LeadModel.findById(doc.leadId).select("leadNo name").lean<{
    _id: unknown;
    leadNo: string;
    name: string;
  } | null>();
  return {
    id: String(doc._id),
    kind: doc.kind === "team_notification" ? "Team notification" : "Visitor confirmation",
    to: doc.to.join(", "),
    subject: doc.subject,
    html: doc.html,
    text: doc.text,
    status: doc.status,
    provider: doc.provider,
    error: doc.error,
    when: formatPktDateTime(doc.createdAt),
    leadId: lead ? String(lead._id) : "",
    leadNo: lead?.leadNo ?? "",
    leadName: lead?.name ?? "",
  };
}

export async function getAutomation() {
  await ready();
  const [sheetDone, sheetFailed, notifyDone, notifyFailed, confirmDone, confirmFailed, followDone, followFailed, runs, failedLeads] =
    await Promise.all([
      LeadModel.countDocuments({ spam: false, "workflow.sheet.status": "done" }),
      LeadModel.countDocuments({ spam: false, "workflow.sheet.status": "failed" }),
      LeadModel.countDocuments({ spam: false, "workflow.notification.status": "done" }),
      LeadModel.countDocuments({ spam: false, "workflow.notification.status": "failed" }),
      LeadModel.countDocuments({ spam: false, "workflow.confirmation.status": "done" }),
      LeadModel.countDocuments({ spam: false, "workflow.confirmation.status": "failed" }),
      LeadModel.countDocuments({ spam: false, "workflow.followUp.status": "done" }),
      LeadModel.countDocuments({ spam: false, "workflow.followUp.status": "failed" }),
      RunModel.find().sort({ createdAt: -1 }).limit(40).lean<
        {
          _id: unknown;
          leadId: unknown;
          step: string;
          trigger: string;
          result: string;
          mode: string | null;
          error: string | null;
          createdAt: Date;
        }[]
      >(),
      LeadModel.find({
        spam: false,
        $or: SIDE_STEPS.map((step) => ({ [`workflow.${step}.status`]: "failed" })),
      })
        .select("leadNo name workflow")
        .limit(40)
        .lean<{ _id: unknown; leadNo: string; name: string; workflow: Workflow }[]>(),
    ]);
  const leadIds = runs.map((run) => run.leadId);
  const leads = await LeadModel.find({ _id: { $in: leadIds } })
    .select("leadNo")
    .lean<{ _id: unknown; leadNo: string }[]>();
  const leadMap = new Map(leads.map((lead) => [String(lead._id), lead.leadNo]));
  const failures = failedLeads.flatMap((lead) =>
    SIDE_STEPS.filter((step) => lead.workflow[step].status === "failed").map((step) => ({
      leadId: String(lead._id),
      leadNo: lead.leadNo,
      name: lead.name,
      step,
      stepLabel: stepLabel(step),
      error: lead.workflow[step].lastError ?? "Failed",
      attempts: lead.workflow[step].attempts,
    })),
  );
  return {
    sheet: sheetIntegration(),
    email: emailIntegration(),
    sheetUrl: googleSheetUrl(),
    authSecretSet: Boolean(process.env.AUTH_SECRET),
    steps: [
      { label: "Website form", detail: "Public enquiry" },
      { label: "Lead saved", detail: "MongoDB, before anything else" },
      { label: "Sheet row", detail: `${sheetDone} done, ${sheetFailed} failed` },
      { label: "Team email", detail: `${notifyDone} done, ${notifyFailed} failed` },
      { label: "Visitor confirmation", detail: `${confirmDone} done, ${confirmFailed} failed` },
      { label: "Follow-up", detail: `${followDone} done, ${followFailed} failed` },
    ],
    failures,
    runs: runs.map((run) => ({
      id: String(run._id),
      when: formatPktDayTime(run.createdAt),
      leadId: String(run.leadId),
      leadNo: leadMap.get(String(run.leadId)) ?? "",
      step: stepLabel(run.step),
      trigger: run.trigger,
      result: run.result,
      mode: run.mode ?? "",
      error: run.error ?? "",
    })),
  };
}

export async function getSettingsData() {
  await ready();
  const [settings, users] = await Promise.all([
    mongoSettings.get(),
    UserModel.find().sort({ name: 1 }).lean<
      { _id: unknown; name: string; email: string; role: "admin" | "sales" | "viewer"; active: boolean }[]
    >(),
  ]);
  return {
    defaultOwnerId: settings.defaultOwnerId ?? "",
    firstFollowUpBusinessDays: settings.firstFollowUpBusinessDays,
    notifyEmails: settings.notifyEmails.join("\n"),
    services: settings.services.join("\n"),
    owners: users
      .filter((user) => user.active && user.role !== "viewer")
      .map((user) => ({ id: String(user._id), name: user.name })),
    users: users.map((user) => ({
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: user.role,
      active: user.active,
    })),
  };
}
