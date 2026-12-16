import { describe, expect, it } from "vitest";
import { addBusinessDays } from "@/lib/business-days";
import { SHEET_COLUMNS } from "@/lib/constants";
import { AppError } from "@/lib/errors";
import type { Actor } from "@/lib/permissions";
import {
  changeStage,
  logTouch,
  retryLeadStep,
  retryOutstanding,
  runPendingSteps,
  submitEnquiry,
} from "@/server/engine";
import { createMemory } from "./memory";

const NOW = new Date("2026-12-16T10:00:00.000Z");
const KEY = "550e8400-e29b-41d4-a716-446655440000";

const sara: Actor = {
  id: "user-sara",
  name: "Sara Khan",
  email: "sara@northline.demo",
  role: "sales",
};
const viewer: Actor = {
  id: "user-omar",
  name: "Omar Farooq",
  email: "viewer@northline.demo",
  role: "viewer",
};

function enquiry(overrides: Record<string, unknown> = {}) {
  return {
    name: "Ayesha Siddiqui",
    email: "ayesha.siddiqui@gmail.com",
    phone: "0300 8241190",
    company: "Siddiqui Residence",
    service: "Full home interior",
    budget: "PKR 2.5–4M",
    message: "We need the ground floor designed before we move in March.",
    preferredContactTime: "Weekday mornings",
    honeypot: "",
    submittedAt: NOW.getTime() - 30_000,
    idempotencyKey: KEY,
    ...overrides,
  };
}

async function submitAndRun(memory = createMemory({ now: NOW }), raw = enquiry()) {
  const result = await submitEnquiry(
    memory.deps,
    raw,
    { ip: "203.0.113.10", source: "website_form", spamCheck: true, rateLimit: true },
  );
  if (!result.ok) return { memory, result, lead: null };
  if (!result.spam && !result.alreadyStored) {
    await runPendingSteps(memory.deps, result.lead.id, { trigger: "submit" });
  }
  const lead = memory.leads.find((item) => item.id === result.lead.id) ?? null;
  return { memory, result, lead };
}

describe("enquiry workflow", () => {
  it("saves the lead before side effects and completes sheet, outbox, and follow-up", async () => {
    const memory = createMemory({ now: NOW });
    const saved = await submitEnquiry(memory.deps, enquiry(), {
      ip: "203.0.113.10",
      source: "website_form",
      spamCheck: true,
      rateLimit: true,
    });
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(saved.lead.pipelineStatus).toBe("new");
    expect(saved.lead.workflow.saved.status).toBe("done");
    expect(saved.lead.workflow.sheet.status).toBe("pending");
    expect(memory.sheetRows.size).toBe(0);
    expect(memory.outbox).toHaveLength(0);

    const lead = await runPendingSteps(memory.deps, saved.lead.id, { trigger: "submit" });
    expect(lead.workflow.sheet).toMatchObject({ status: "done", mode: "in_app" });
    expect(lead.workflow.notification).toMatchObject({ status: "done", mode: "logged" });
    expect(lead.workflow.confirmation).toMatchObject({ status: "done", mode: "logged" });
    expect(lead.workflow.followUp.status).toBe("done");
    expect(lead.ownerId).toBe("user-sara");
    expect(lead.nextFollowUpAt?.toISOString()).toBe(addBusinessDays(NOW, 1).toISOString());

    expect(memory.sheetRows.size).toBe(1);
    const row = memory.sheetRows.get(lead.id);
    expect(row?.values["Lead ID"]).toBe(lead.leadNo);
    expect(row?.values.Status).toBe("New");
    expect(row?.values.Owner).toBe("Sara Khan");
    expect(SHEET_COLUMNS.every((column) => column in (row?.values ?? {}))).toBe(true);

    expect(memory.outbox).toHaveLength(2);
    const team = memory.outbox.find((item) => item.kind === "team_notification");
    const visitor = memory.outbox.find((item) => item.kind === "visitor_confirmation");
    expect(team).toMatchObject({
      status: "logged",
      provider: "logged",
      subject: "New enquiry from Ayesha Siddiqui",
      to: ["studio@northline.demo"],
    });
    expect(team?.html).toContain(lead.leadNo);
    expect(team?.html).toContain(`/app/leads/${lead.id}`);
    expect(team?.status).not.toBe("sent");
    expect(visitor).toMatchObject({
      status: "logged",
      to: ["ayesha.siddiqui@gmail.com"],
      subject: "We received your enquiry",
    });

    const first = memory.followUps.filter((item) => item.title === "First contact");
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({
      assignedTo: "user-sara",
      status: "open",
      auto: true,
    });
  });

  it("keeps the lead when the sheet fails, then retries without a duplicate row or email", async () => {
    const memory = createMemory({ now: NOW });
    memory.failSheet(1);
    const saved = await submitEnquiry(memory.deps, enquiry(), {
      ip: "203.0.113.10",
      source: "website_form",
      spamCheck: true,
      rateLimit: false,
    });
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    const failed = await runPendingSteps(memory.deps, saved.lead.id, { trigger: "submit" });
    expect(failed.workflow.sheet.status).toBe("failed");
    expect(failed.workflow.sheet.lastError).toBe("Sheet timeout");
    expect(failed.workflow.notification.status).toBe("done");
    expect(failed.workflow.followUp.status).toBe("done");
    expect(memory.sheetRows.size).toBe(0);
    expect(memory.outbox).toHaveLength(2);
    expect(memory.leads).toHaveLength(1);

    const retried = await retryLeadStep(memory.deps, sara, failed.id, "sheet");
    expect(retried.workflow.sheet.status).toBe("done");
    expect(memory.sheetRows.size).toBe(1);
    expect(memory.outbox).toHaveLength(2);
    expect(memory.followUps.filter((item) => item.title === "First contact")).toHaveLength(1);

    await runPendingSteps(memory.deps, failed.id, { trigger: "retry" });
    expect(memory.sheetRows.size).toBe(1);
    expect(memory.outbox).toHaveLength(2);
  });

  it("stops cron retries after five attempts and still allows a manual retry", async () => {
    const memory = createMemory({ now: NOW });
    memory.failSheet(6);
    const saved = await submitEnquiry(memory.deps, enquiry(), {
      ip: "203.0.113.11",
      source: "website_form",
      spamCheck: true,
      rateLimit: false,
    });
    if (!saved.ok) throw new Error("expected save");
    await runPendingSteps(memory.deps, saved.lead.id, { trigger: "submit" });
    for (let attempt = 0; attempt < 6; attempt += 1) {
      await retryOutstanding(memory.deps, null, "cron");
    }
    const lead = memory.leads[0];
    expect(lead?.workflow.sheet.attempts).toBe(5);
    expect(lead?.workflow.sheet.status).toBe("failed");
    expect(lead?.needsWorkflow).toBe(false);

    memory.failSheet(0);
    const manual = await retryLeadStep(memory.deps, sara, saved.lead.id, "sheet");
    expect(manual.workflow.sheet.status).toBe("done");
    expect(memory.sheetRows.size).toBe(1);
  });

  it("treats a honeypot or a too-fast submit as spam and skips side effects", async () => {
    const honeypot = await submitAndRun(
      createMemory({ now: NOW }),
      enquiry({ honeypot: "https://spam.example", idempotencyKey: "550e8400-e29b-41d4-a716-446655440001" }),
    );
    expect(honeypot.result.ok).toBe(true);
    if (!honeypot.result.ok) return;
    expect(honeypot.result.spam).toBe(true);
    expect(honeypot.lead?.workflow.notification.status).toBe("skipped");
    expect(honeypot.lead?.workflow.followUp.status).toBe("skipped");
    expect(honeypot.memory.outbox).toHaveLength(0);
    expect(honeypot.memory.followUps).toHaveLength(0);
    expect(honeypot.memory.sheetRows.size).toBe(0);

    const fast = await submitAndRun(
      createMemory({ now: NOW }),
      enquiry({
        submittedAt: NOW.getTime() - 500,
        idempotencyKey: "550e8400-e29b-41d4-a716-446655440002",
      }),
    );
    expect(fast.result.ok && fast.result.spam).toBe(true);
    expect(fast.memory.outbox).toHaveLength(0);
  });

  it("collapses a double submit with the same idempotency key", async () => {
    const memory = createMemory({ now: NOW });
    const meta = {
      ip: "203.0.113.12",
      source: "website_form" as const,
      spamCheck: true,
      rateLimit: false,
    };
    const first = await submitEnquiry(memory.deps, enquiry(), meta);
    const second = await submitEnquiry(memory.deps, enquiry(), meta);
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(second.alreadyStored).toBe(true);
    expect(second.lead.id).toBe(first.lead.id);
    expect(memory.leads).toHaveLength(1);
    await runPendingSteps(memory.deps, first.lead.id, { trigger: "submit" });
    await runPendingSteps(memory.deps, first.lead.id, { trigger: "submit" });
    expect(memory.sheetRows.size).toBe(1);
    expect(memory.outbox).toHaveLength(2);
    expect(memory.followUps.filter((item) => item.auto)).toHaveLength(1);
  });

  it("links a second enquiry from the same email within 24 hours", async () => {
    const memory = createMemory({ now: NOW });
    const meta = {
      ip: "203.0.113.13",
      source: "website_form" as const,
      spamCheck: true,
      rateLimit: false,
    };
    const first = await submitEnquiry(memory.deps, enquiry(), meta);
    const second = await submitEnquiry(
      memory.deps,
      enquiry({
        idempotencyKey: "550e8400-e29b-41d4-a716-446655440010",
        message: "Adding the kitchen to the same house project as well.",
      }),
      meta,
    );
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(memory.leads).toHaveLength(2);
    expect(second.lead.duplicateOfLeadId).toBe(first.lead.id);
    const note = memory.activities.find(
      (item) => item.leadId === first.lead.id && item.summary.includes(second.lead.leadNo),
    );
    expect(note?.type).toBe("note");
  });

  it("rejects an invalid form before creating a lead", async () => {
    const memory = createMemory({ now: NOW });
    const result = await submitEnquiry(
      memory.deps,
      enquiry({ name: "A", email: "not-an-email", message: "too short" }),
      { ip: "203.0.113.14", source: "website_form", spamCheck: true, rateLimit: false },
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.name).toBeTruthy();
    expect(result.errors.email).toBeTruthy();
    expect(result.errors.message).toBeTruthy();
    expect(memory.leads).toHaveLength(0);
  });

  it("rate limits an address after eight enquiries in an hour", async () => {
    const memory = createMemory({ now: NOW });
    const meta = {
      ip: "203.0.113.15",
      source: "website_form" as const,
      spamCheck: true,
      rateLimit: true,
    };
    for (let index = 0; index < 8; index += 1) {
      const result = await submitEnquiry(
        memory.deps,
        enquiry({
          email: `person${index}@example.com`,
          idempotencyKey: `550e8400-e29b-41d4-a716-44665544010${index}`,
        }),
        meta,
      );
      expect(result.ok).toBe(true);
    }
    const blocked = await submitEnquiry(
      memory.deps,
      enquiry({
        email: "ninth@example.com",
        idempotencyKey: "550e8400-e29b-41d4-a716-446655440099",
      }),
      meta,
    );
    expect(blocked.ok).toBe(false);
    expect(memory.leads).toHaveLength(8);
  });

  it("rejects a stage change from a viewer and updates the sheet when sales moves a lead", async () => {
    const { memory, lead } = await submitAndRun();
    if (!lead) throw new Error("expected lead");
    await expect(changeStage(memory.deps, viewer, lead.id, "contacted")).rejects.toBeInstanceOf(
      AppError,
    );
    expect(memory.leads[0]?.pipelineStatus).toBe("new");

    const moved = await changeStage(memory.deps, sara, lead.id, "contacted");
    expect(moved.pipelineStatus).toBe("contacted");
    expect(memory.sheetRows.get(lead.id)?.values.Status).toBe("Contacted");
    expect(memory.activities.some((item) => item.type === "stage_changed")).toBe(true);
    expect(memory.activities.some((item) => item.type === "call" || item.type === "follow_up_done")).toBe(
      true,
    );
    const first = memory.followUps.find((item) => item.title === "First contact");
    expect(first?.status).toBe("done");

    await logTouch(memory.deps, sara, {
      leadId: lead.id,
      type: "call",
      summary: "Spoke with her husband. Site visit Thursday.",
      completeFollowUp: false,
      nextFollowUpAt: addBusinessDays(NOW, 2),
    });
    expect(memory.activities.some((item) => item.type === "call")).toBe(true);
    const stored = memory.leads[0];
    expect(stored?.nextFollowUpAt?.toISOString()).toBe(addBusinessDays(NOW, 2).toISOString());
    expect(memory.sheetRows.get(lead.id)?.values["Next follow-up"]).not.toBe("");
  });

  it("records a real send as sent when the email adapter is not the log", async () => {
    const memory = createMemory({ now: NOW, emailMode: "resend" });
    const saved = await submitEnquiry(memory.deps, enquiry(), {
      ip: "203.0.113.16",
      source: "website_form",
      spamCheck: true,
      rateLimit: false,
    });
    if (!saved.ok) throw new Error("expected save");
    await runPendingSteps(memory.deps, saved.lead.id, { trigger: "submit" });
    expect(memory.outbox.every((item) => item.status === "sent")).toBe(true);
    expect(memory.leads[0]?.workflow.notification.mode).toBe("resend");
  });
});
