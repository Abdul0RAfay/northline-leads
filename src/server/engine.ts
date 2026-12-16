import { addBusinessDays } from "@/lib/business-days";
import {
  CRON_PENDING_GRACE_MS,
  EXTERNAL_TIMEOUT_MS,
  MAX_STEP_ATTEMPTS,
  PIPELINE_STATUSES,
  RATE_LIMIT_PER_HOUR,
  SIDE_STEPS,
  SPAM_MIN_MS,
  type PipelineStatus,
  type SideStep,
  type WorkflowStepName,
} from "@/lib/constants";
import { AppError, DuplicateKeyError } from "@/lib/errors";
import { statusLabel, stepLabel } from "@/lib/format";
import type { EmailMode, StepMode } from "@/lib/integration";
import { assertCan, type Actor } from "@/lib/permissions";
import { buildSheetValues } from "@/lib/sheet";
import { enquirySchema, fieldErrors } from "@/lib/validators";
import type {
  Activity,
  Deps,
  FollowUp,
  Lead,
  RunOptions,
  Trigger,
  Workflow,
  WorkflowStep,
} from "@/server/domain";
import {
  notificationSummary,
  sheetActivitySummary,
  teamNotification,
  visitorConfirmation,
} from "@/server/messages";

export type SubmitMeta = {
  ip: string;
  source: "website_form" | "manual";
  spamCheck: boolean;
  rateLimit: boolean;
};

export type SubmitResult =
  | { ok: false; errors: Record<string, string> }
  | { ok: true; lead: Lead; alreadyStored: boolean; spam: boolean };

const HOUR_MS = 60 * 60 * 1000;

export function blankStep(status: WorkflowStep["status"], at: Date | null): WorkflowStep {
  return {
    status,
    mode: null,
    attempts: 0,
    lastError: null,
    lastTriedAt: null,
    completedAt: status === "done" || status === "skipped" ? at : null,
    externalRef: null,
  };
}

export function initialWorkflow(spam: boolean, now: Date): Workflow {
  const side = spam ? blankStep("skipped", now) : blankStep("pending", null);
  return {
    saved: blankStep("done", now),
    sheet: { ...side },
    notification: { ...side },
    confirmation: { ...side },
    followUp: { ...side },
  };
}

export function needsWorkflow(workflow: Workflow): boolean {
  return SIDE_STEPS.some((step) => {
    const state = workflow[step];
    if (state.status === "pending") return true;
    return state.status === "failed" && state.attempts < MAX_STEP_ATTEMPTS;
  });
}

export function withTimeout<T>(work: Promise<T>, ms = EXTERNAL_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Timed out after 8s")), ms);
  });
  return Promise.race([work, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

function detectSpam(honeypot: string, submittedAt: number, now: Date): boolean {
  if (honeypot.trim()) return true;
  if (!Number.isFinite(submittedAt) || submittedAt <= 0) return true;
  if (submittedAt > now.getTime() + 30_000) return true;
  return now.getTime() - submittedAt < SPAM_MIN_MS;
}

async function record(
  deps: Deps,
  input: Omit<Activity, "id">,
): Promise<void> {
  await deps.activities.add(input);
}

export async function submitEnquiry(
  deps: Deps,
  raw: unknown,
  meta: SubmitMeta,
): Promise<SubmitResult> {
  const settings = await deps.settings.get();
  const parsed = enquirySchema(settings.services).safeParse(raw);
  if (!parsed.success) {
    return { ok: false, errors: fieldErrors(parsed.error) };
  }
  const data = parsed.data;
  const now = deps.now();

  if (meta.rateLimit) {
    const allowed = await deps.rateLimit.allow(
      `ip:${meta.ip || "unknown"}`,
      RATE_LIMIT_PER_HOUR,
      HOUR_MS,
      now,
    );
    if (!allowed) {
      return {
        ok: false,
        errors: {
          form: "Too many enquiries from this network. Try again in a little while.",
        },
      };
    }
  }

  const existing = await deps.leads.findByIdempotencyKey(data.idempotencyKey);
  if (existing) {
    return { ok: true, lead: existing, alreadyStored: true, spam: existing.spam };
  }

  const spam = meta.spamCheck
    ? detectSpam(data.honeypot, data.submittedAt, now)
    : false;
  const since = new Date(now.getTime() - 24 * HOUR_MS);
  const duplicateOf = spam
    ? null
    : await deps.leads.findOriginalByEmail(data.email.toLowerCase(), since);

  let lead: Lead;
  try {
    lead = await deps.leads.insert({
      name: data.name,
      email: data.email.toLowerCase(),
      phone: data.phone,
      company: data.company,
      service: data.service,
      budget: data.budget,
      message: data.message,
      preferredContactTime: data.preferredContactTime,
      source: meta.source,
      pipelineStatus: "new",
      ownerId: null,
      nextFollowUpAt: null,
      duplicateOfLeadId: duplicateOf?.id ?? null,
      spam,
      idempotencyKey: data.idempotencyKey,
      workflow: initialWorkflow(spam, now),
      sheetRow: null,
      needsWorkflow: !spam,
    });
  } catch (error) {
    if (error instanceof DuplicateKeyError) {
      const raced = await deps.leads.findByIdempotencyKey(data.idempotencyKey);
      if (raced) {
        return { ok: true, lead: raced, alreadyStored: true, spam: raced.spam };
      }
    }
    throw error;
  }

  await deps.runs.add({
    leadId: lead.id,
    step: "saved",
    trigger: "submit",
    result: "done",
    mode: null,
    durationMs: 0,
    error: null,
    createdAt: now,
  });

  if (spam) {
    await record(deps, {
      leadId: lead.id,
      actorId: null,
      type: "enquiry_received",
      summary: "Enquiry held back by the spam check",
      meta: {},
      createdAt: now,
    });
    for (const step of SIDE_STEPS) {
      await deps.runs.add({
        leadId: lead.id,
        step,
        trigger: "submit",
        result: "skipped",
        mode: null,
        durationMs: 0,
        error: null,
        createdAt: now,
      });
    }
    return { ok: true, lead, alreadyStored: false, spam: true };
  }

  await record(deps, {
    leadId: lead.id,
    actorId: null,
    type: "enquiry_received",
    summary: duplicateOf
      ? `Repeat enquiry from ${lead.name}, linked to ${duplicateOf.leadNo}`
      : `Enquiry received from ${lead.name}`,
    meta: duplicateOf
      ? { linkedLeadId: duplicateOf.id, linkedLeadNo: duplicateOf.leadNo }
      : {},
    createdAt: now,
  });
  if (duplicateOf) {
    await record(deps, {
      leadId: duplicateOf.id,
      actorId: null,
      type: "note",
      summary: `Repeat enquiry ${lead.leadNo} from the same email`,
      meta: { linkedLeadId: lead.id, linkedLeadNo: lead.leadNo },
      createdAt: now,
    });
  }

  return { ok: true, lead, alreadyStored: false, spam: false };
}

async function mustLead(deps: Deps, id: string): Promise<Lead> {
  const lead = await deps.leads.findById(id);
  if (!lead) throw new AppError("Lead not found.");
  return lead;
}

export async function runPendingSteps(
  deps: Deps,
  leadId: string,
  options: RunOptions,
): Promise<Lead> {
  const initial = await mustLead(deps, leadId);
  if (initial.spam) return initial;
  const steps: SideStep[] = options.forceStep ? [options.forceStep] : [...SIDE_STEPS];
  for (const step of steps) {
    const lead = await mustLead(deps, leadId);
    const state = lead.workflow[step];
    if (state.status === "done" || state.status === "skipped") continue;
    if (
      state.status === "failed" &&
      state.attempts >= MAX_STEP_ATTEMPTS &&
      !options.ignoreAttemptCap
    ) {
      continue;
    }
    if (
      state.status === "pending" &&
      options.trigger === "cron" &&
      deps.now().getTime() - lead.updatedAt.getTime() < CRON_PENDING_GRACE_MS
    ) {
      continue;
    }
    await executeStep(deps, lead, step, options.trigger);
  }
  const finished = await mustLead(deps, leadId);
  if (!finished.spam && finished.workflow.sheet.status === "done") {
    await bestEffortSheet(deps, leadId);
  }
  return mustLead(deps, leadId);
}

async function executeStep(
  deps: Deps,
  lead: Lead,
  step: SideStep,
  trigger: Trigger,
): Promise<void> {
  const started = Date.now();
  const attempts = lead.workflow[step].attempts + 1;
  await deps.leads.setStep(lead.id, step, {
    ...lead.workflow[step],
    attempts,
    lastTriedAt: deps.now(),
  });

  try {
    const result = await runStep(deps, lead, step);
    await deps.leads.setStep(lead.id, step, {
      status: "done",
      mode: result.mode,
      attempts,
      lastError: null,
      lastTriedAt: deps.now(),
      completedAt: deps.now(),
      externalRef: result.externalRef,
    });
    await deps.runs.add({
      leadId: lead.id,
      step,
      trigger,
      result: "done",
      mode: result.mode,
      durationMs: Date.now() - started,
      error: null,
      createdAt: deps.now(),
    });
    if (attempts > 1) {
      await record(deps, {
        leadId: lead.id,
        actorId: null,
        type: "step_retried",
        summary: `${stepLabel(step)} completed on retry`,
        meta: { step },
        createdAt: deps.now(),
      });
    } else if (result.activity) {
      await record(deps, {
        leadId: lead.id,
        actorId: null,
        type: result.activity.type,
        summary: result.activity.summary,
        meta: result.activity.meta,
        createdAt: deps.now(),
      });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Step failed";
    await deps.leads.setStep(lead.id, step, {
      status: "failed",
      mode: modeFor(deps, step),
      attempts,
      lastError: message,
      lastTriedAt: deps.now(),
      completedAt: null,
      externalRef: lead.workflow[step].externalRef,
    });
    await deps.runs.add({
      leadId: lead.id,
      step,
      trigger,
      result: "failed",
      mode: modeFor(deps, step),
      durationMs: Date.now() - started,
      error: message,
      createdAt: deps.now(),
    });
    await record(deps, {
      leadId: lead.id,
      actorId: null,
      type: "step_failed",
      summary: `${stepLabel(step)} failed: ${message}`,
      meta: { step },
      createdAt: deps.now(),
    });
  }
}

function modeFor(deps: Deps, step: SideStep): StepMode {
  if (step === "sheet") return deps.sheet.mode;
  if (step === "notification" || step === "confirmation") return deps.email.mode;
  return null;
}

type StepResult = {
  mode: StepMode;
  externalRef: string | null;
  activity?: {
    type: Activity["type"];
    summary: string;
    meta: Record<string, string>;
  };
};

async function runStep(deps: Deps, lead: Lead, step: SideStep): Promise<StepResult> {
  if (step === "sheet") return syncSheet(deps, lead, true);
  if (step === "notification") return sendNotification(deps, lead);
  if (step === "confirmation") return sendConfirmation(deps, lead);
  return createFirstContact(deps, lead);
}

async function syncSheet(deps: Deps, lead: Lead, recordActivity: boolean): Promise<StepResult> {
  const owner = lead.ownerId ? await deps.users.findById(lead.ownerId) : null;
  const values = buildSheetValues({
    receivedAt: lead.createdAt,
    leadNo: lead.leadNo,
    name: lead.name,
    email: lead.email,
    phone: lead.phone,
    company: lead.company,
    service: lead.service,
    budget: lead.budget,
    message: lead.message,
    source: lead.source,
    status: lead.pipelineStatus,
    ownerName: owner?.name ?? "",
    nextFollowUpAt: lead.nextFollowUpAt,
  });
  const saved = await withTimeout(
    deps.sheet.upsert({ leadId: lead.id, leadNo: lead.leadNo, values }),
  );
  await deps.leads.patch(lead.id, { sheetRow: saved.rowNumber });
  return {
    mode: deps.sheet.mode,
    externalRef: saved.externalRef,
    activity: recordActivity
      ? {
          type: "sheet_synced",
          summary: sheetActivitySummary(lead, deps.sheet.mode),
          meta: { mode: deps.sheet.mode },
        }
      : undefined,
  };
}

async function sendNotification(deps: Deps, lead: Lead): Promise<StepResult> {
  const settings = await deps.settings.get();
  const recipients = settings.notifyEmails;
  if (recipients.length === 0) {
    throw new Error("No notification recipient is configured.");
  }
  const sendKey = `notify:${lead.id}`;
  const existing = await deps.outbox.findBySendKey(sendKey);
  if (existing && (existing.status === "sent" || existing.status === "logged")) {
    return {
      mode: existing.status === "logged" ? "logged" : deps.email.mode,
      externalRef: existing.id,
    };
  }
  const original = lead.duplicateOfLeadId
    ? await deps.leads.findById(lead.duplicateOfLeadId)
    : null;
  const message = teamNotification(lead, deps.appUrl, original?.leadNo ?? null);
  return deliver(deps, {
    leadId: lead.id,
    kind: "team_notification",
    sendKey,
    to: recipients,
    ...message,
    summaryKind: "team",
  });
}

async function sendConfirmation(deps: Deps, lead: Lead): Promise<StepResult> {
  if (!lead.email) {
    return { mode: null, externalRef: null };
  }
  const sendKey = `confirm:${lead.id}`;
  const existing = await deps.outbox.findBySendKey(sendKey);
  if (existing && (existing.status === "sent" || existing.status === "logged")) {
    return {
      mode: existing.status === "logged" ? "logged" : deps.email.mode,
      externalRef: existing.id,
    };
  }
  const message = visitorConfirmation(lead);
  return deliver(deps, {
    leadId: lead.id,
    kind: "visitor_confirmation",
    sendKey,
    to: [lead.email],
    ...message,
    summaryKind: "visitor",
  });
}

async function deliver(
  deps: Deps,
  input: {
    leadId: string;
    kind: "team_notification" | "visitor_confirmation";
    sendKey: string;
    to: string[];
    subject: string;
    html: string;
    text: string;
    summaryKind: "team" | "visitor";
  },
): Promise<StepResult> {
  try {
    const result = await withTimeout(
      deps.email.send({
        to: input.to,
        subject: input.subject,
        html: input.html,
        text: input.text,
      }),
    );
    const status = deps.email.mode === "logged" ? "logged" : "sent";
    const saved = await deps.outbox.save({
      leadId: input.leadId,
      kind: input.kind,
      to: input.to,
      subject: input.subject,
      html: input.html,
      text: input.text,
      status,
      provider: result.provider,
      error: null,
      sendKey: input.sendKey,
      createdAt: deps.now(),
    });
    return {
      mode: deps.email.mode,
      externalRef: result.externalRef ?? saved.id,
      activity: {
        type: "notification_sent",
        summary: notificationSummary(input.summaryKind, deps.email.mode, input.to.join(", ")),
        meta: { delivery: status, kind: input.kind },
      },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Email failed";
    await deps.outbox.save({
      leadId: input.leadId,
      kind: input.kind,
      to: input.to,
      subject: input.subject,
      html: input.html,
      text: input.text,
      status: "failed",
      provider: deps.email.mode,
      error: message,
      sendKey: input.sendKey,
      createdAt: deps.now(),
    });
    throw error;
  }
}

async function createFirstContact(deps: Deps, lead: Lead): Promise<StepResult> {
  const key = `first-contact:${lead.id}`;
  const existing = await deps.followUps.findByDedupeKey(key);
  if (existing) {
    return { mode: null, externalRef: existing.id };
  }
  const settings = await deps.settings.get();
  const dueAt = addBusinessDays(deps.now(), settings.firstFollowUpBusinessDays);
  const assignedTo = lead.ownerId ?? settings.defaultOwnerId;
  const followUp = await deps.followUps.create({
    leadId: lead.id,
    title: "First contact",
    type: "call",
    dueAt,
    assignedTo,
    auto: true,
    dedupeKey: key,
  });
  const owner = assignedTo ? await deps.users.findById(assignedTo) : null;
  await deps.leads.patch(lead.id, {
    ownerId: lead.ownerId ?? assignedTo,
    nextFollowUpAt: dueAt,
  });
  const when = dueAt.toLocaleString("en-GB", {
    timeZone: "Asia/Karachi",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  return {
    mode: null,
    externalRef: followUp.id,
    activity: {
      type: "note",
      summary: owner
        ? `First contact scheduled for ${when} PKT, assigned to ${owner.name}`
        : `First contact scheduled for ${when} PKT`,
      meta: { followUpId: followUp.id },
    },
  };
}

export async function bestEffortSheet(deps: Deps, leadId: string): Promise<void> {
  const lead = await mustLead(deps, leadId);
  if (lead.spam) return;
  const state = lead.workflow.sheet;
  try {
    const result = await syncSheet(deps, lead, false);
    if (state.status === "done" || state.status === "failed") {
      await deps.leads.setStep(lead.id, "sheet", {
        ...state,
        status: "done",
        mode: result.mode,
        lastError: null,
        completedAt: deps.now(),
        externalRef: result.externalRef,
        lastTriedAt: deps.now(),
      });
    }
  } catch (error) {
    if (state.status !== "done" && state.status !== "failed") return;
    const message = error instanceof Error ? error.message : "Sheet sync failed";
    const attempts = state.attempts + 1;
    await deps.leads.setStep(lead.id, "sheet", {
      ...state,
      status: "failed",
      mode: deps.sheet.mode,
      attempts,
      lastError: message,
      lastTriedAt: deps.now(),
      completedAt: null,
    });
    await deps.runs.add({
      leadId: lead.id,
      step: "sheet",
      trigger: "manual",
      result: "failed",
      mode: deps.sheet.mode,
      durationMs: 0,
      error: message,
      createdAt: deps.now(),
    });
    await record(deps, {
      leadId: lead.id,
      actorId: null,
      type: "step_failed",
      summary: `Sheet row failed: ${message}`,
      meta: { step: "sheet" },
      createdAt: deps.now(),
    });
  }
}

async function refreshNextFollowUp(deps: Deps, leadId: string): Promise<void> {
  const followUps = await deps.followUps.listByLead(leadId);
  const open = followUps
    .filter((item) => item.status === "open")
    .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
  await deps.leads.patch(leadId, { nextFollowUpAt: open[0]?.dueAt ?? null });
}

async function completeFollowUpRecord(
  deps: Deps,
  followUp: FollowUp,
  outcome: string,
  actorId: string | null,
): Promise<void> {
  if (followUp.status !== "open") return;
  await deps.followUps.markDone(followUp.id, outcome, deps.now());
  await record(deps, {
    leadId: followUp.leadId,
    actorId,
    type: "follow_up_done",
    summary: `${followUp.title} done. ${outcome}`.trim(),
    meta: { followUpId: followUp.id },
    createdAt: deps.now(),
  });
}

export async function changeStage(
  deps: Deps,
  actor: Actor,
  leadId: string,
  status: PipelineStatus,
): Promise<Lead> {
  assertCan(actor.role, "write");
  if (!PIPELINE_STATUSES.includes(status)) throw new AppError("Unknown stage.");
  const lead = await mustLead(deps, leadId);
  if (lead.pipelineStatus === status) return lead;
  const from = lead.pipelineStatus;
  await deps.leads.patch(leadId, { pipelineStatus: status });
  await record(deps, {
    leadId,
    actorId: actor.id,
    type: "stage_changed",
    summary: `Stage changed from ${statusLabel(from)} to ${statusLabel(status)}`,
    meta: { from, to: status },
    createdAt: deps.now(),
  });
  const followUps = await deps.followUps.listByLead(leadId);
  if (from === "new" && status !== "new") {
    const first = followUps.find((item) => item.auto && item.title === "First contact");
    if (first) {
      await completeFollowUpRecord(deps, first, `Moved to ${statusLabel(status)}`, actor.id);
    }
  }
  if (status === "won" || status === "lost") {
    const open = await deps.followUps.listByLead(leadId);
    for (const item of open) {
      await completeFollowUpRecord(
        deps,
        item,
        `Lead marked ${statusLabel(status)}`,
        actor.id,
      );
    }
  }
  await refreshNextFollowUp(deps, leadId);
  await bestEffortSheet(deps, leadId);
  return mustLead(deps, leadId);
}

export async function assignOwner(
  deps: Deps,
  actor: Actor,
  leadId: string,
  ownerId: string | null,
): Promise<Lead> {
  assertCan(actor.role, "write");
  const lead = await mustLead(deps, leadId);
  if (lead.ownerId === ownerId) return lead;
  const next = ownerId ? await deps.users.findById(ownerId) : null;
  if (ownerId && !next) throw new AppError("That person is not on the team.");
  const previous = lead.ownerId ? await deps.users.findById(lead.ownerId) : null;
  await deps.leads.patch(leadId, { ownerId });
  await record(deps, {
    leadId,
    actorId: actor.id,
    type: "owner_changed",
    summary: next
      ? `Owner changed from ${previous?.name ?? "unassigned"} to ${next.name}`
      : `Owner cleared (was ${previous?.name ?? "unassigned"})`,
    meta: { ownerId: ownerId ?? "" },
    createdAt: deps.now(),
  });
  await bestEffortSheet(deps, leadId);
  return mustLead(deps, leadId);
}

export async function logTouch(
  deps: Deps,
  actor: Actor,
  input: {
    leadId: string;
    type: "call" | "email" | "meeting" | "note";
    summary: string;
    completeFollowUp: boolean;
    nextFollowUpAt: Date | null;
  },
): Promise<void> {
  assertCan(actor.role, "write");
  const lead = await mustLead(deps, input.leadId);
  const summary = input.summary.trim();
  if (summary.length < 2) throw new AppError("Write a short note about what happened.");
  await record(deps, {
    leadId: lead.id,
    actorId: actor.id,
    type: input.type,
    summary,
    meta: {},
    createdAt: deps.now(),
  });
  if (input.completeFollowUp) {
    const open = (await deps.followUps.listByLead(lead.id))
      .filter((item) => item.status === "open")
      .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
    const current = open[0];
    if (current) await completeFollowUpRecord(deps, current, summary, actor.id);
  }
  if (input.nextFollowUpAt) {
    const type =
      input.type === "note" ? "other" : input.type === "meeting" ? "meeting" : input.type;
    await deps.followUps.create({
      leadId: lead.id,
      title: "Follow up",
      type,
      dueAt: input.nextFollowUpAt,
      assignedTo: lead.ownerId ?? actor.id,
      auto: false,
      dedupeKey: null,
    });
  }
  await refreshNextFollowUp(deps, lead.id);
  await bestEffortSheet(deps, lead.id);
}

export async function updateLeadDetails(
  deps: Deps,
  actor: Actor,
  leadId: string,
  patch: {
    name: string;
    email: string;
    phone: string;
    company: string;
    service: string;
    budget: string;
    message: string;
    preferredContactTime: string;
  },
): Promise<Lead> {
  assertCan(actor.role, "write");
  await mustLead(deps, leadId);
  await deps.leads.patch(leadId, {
    ...patch,
    email: patch.email.toLowerCase(),
  });
  await record(deps, {
    leadId,
    actorId: actor.id,
    type: "note",
    summary: "Contact details updated",
    meta: {},
    createdAt: deps.now(),
  });
  await bestEffortSheet(deps, leadId);
  return mustLead(deps, leadId);
}

export async function completeFollowUp(
  deps: Deps,
  actor: Actor,
  followUpId: string,
  outcome: string,
): Promise<void> {
  assertCan(actor.role, "write");
  const followUp = await deps.followUps.findById(followUpId);
  if (!followUp) throw new AppError("Follow-up not found.");
  await completeFollowUpRecord(
    deps,
    followUp,
    outcome.trim() || "Marked done",
    actor.id,
  );
  await refreshNextFollowUp(deps, followUp.leadId);
  await bestEffortSheet(deps, followUp.leadId);
}

export async function rescheduleFollowUp(
  deps: Deps,
  actor: Actor,
  followUpId: string,
  dueAt: Date,
): Promise<void> {
  assertCan(actor.role, "write");
  const followUp = await deps.followUps.findById(followUpId);
  if (!followUp) throw new AppError("Follow-up not found.");
  if (followUp.status !== "open") throw new AppError("That follow-up is already closed.");
  await deps.followUps.reschedule(followUpId, dueAt);
  await record(deps, {
    leadId: followUp.leadId,
    actorId: actor.id,
    type: "note",
    summary: `Follow-up rescheduled to ${dueAt.toLocaleString("en-GB", {
      timeZone: "Asia/Karachi",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })} PKT`,
    meta: { followUpId },
    createdAt: deps.now(),
  });
  await refreshNextFollowUp(deps, followUp.leadId);
  await bestEffortSheet(deps, followUp.leadId);
}

export async function retryLeadStep(
  deps: Deps,
  actor: Actor,
  leadId: string,
  step: WorkflowStepName,
): Promise<Lead> {
  assertCan(actor.role, "write");
  if (step === "saved" || !SIDE_STEPS.includes(step as SideStep)) {
    throw new AppError("That step cannot be retried.");
  }
  return runPendingSteps(deps, leadId, {
    trigger: "retry",
    forceStep: step as SideStep,
    ignoreAttemptCap: true,
  });
}

export async function retryOutstanding(
  deps: Deps,
  actor: Actor | null,
  trigger: "cron" | "retry",
): Promise<{ count: number }> {
  if (actor) assertCan(actor.role, "write");
  const leads = await deps.leads.listForRetry();
  for (const lead of leads) {
    await runPendingSteps(deps, lead.id, {
      trigger,
      ignoreAttemptCap: trigger !== "cron",
    });
  }
  return { count: leads.length };
}

export function deliveryStatusFor(mode: EmailMode): "logged" | "sent" {
  return mode === "logged" ? "logged" : "sent";
}
