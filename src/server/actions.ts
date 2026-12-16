"use server";

import { after } from "next/server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AuthError } from "next-auth";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { signIn, signOut } from "@/auth";
import { STUDIO_PHONE, type PipelineStatus, PIPELINE_STATUSES, SIDE_STEPS } from "@/lib/constants";
import { pktDateInputToDate, pktLocalInputToDate } from "@/lib/business-days";
import { AppError, errorMessage } from "@/lib/errors";
import { requireAdmin, requireWriter } from "@/lib/session";
import {
  enquirySchema,
  fieldErrors,
  manualLeadSchema,
  parseNotifyEmails,
  parseServices,
  settingsSchema,
  touchSchema,
  userSchema,
} from "@/lib/validators";
import { SettingsModel, UserModel } from "@/models";
import { connectDB } from "@/lib/db";
import { getDeps } from "@/server/context";
import {
  assignOwner,
  changeStage,
  completeFollowUp,
  logTouch,
  rescheduleFollowUp,
  retryLeadStep,
  retryOutstanding,
  runPendingSteps,
  submitEnquiry,
  updateLeadDetails,
} from "@/server/engine";
import { seedDemo } from "@/server/seed";
import type { WorkflowStepName } from "@/lib/constants";

function redirectError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    String((error as { digest: unknown }).digest).startsWith("NEXT_REDIRECT")
  );
}

async function clientIp(): Promise<string> {
  const headerStore = await headers();
  return (
    headerStore.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headerStore.get("x-real-ip") ||
    "local"
  );
}

function readEnquiry(formData: FormData) {
  return {
    name: String(formData.get("name") ?? ""),
    email: String(formData.get("email") ?? ""),
    phone: String(formData.get("phone") ?? ""),
    company: String(formData.get("company") ?? ""),
    service: String(formData.get("service") ?? ""),
    budget: String(formData.get("budget") ?? ""),
    message: String(formData.get("message") ?? ""),
    preferredContactTime: String(formData.get("preferredContactTime") ?? ""),
    honeypot: String(formData.get("company_website") ?? ""),
    submittedAt: String(formData.get("submittedAt") ?? ""),
    idempotencyKey: String(formData.get("idempotencyKey") ?? ""),
  };
}

export async function submitEnquiryAction(
  _prev: { errors: Record<string, string> },
  formData: FormData,
): Promise<{ errors: Record<string, string> }> {
  const raw = readEnquiry(formData);
  const preliminary = enquirySchema(raw.service ? [raw.service] : []).safeParse(raw);
  if (!preliminary.success) return { errors: fieldErrors(preliminary.error) };
  try {
    const deps = await getDeps();
    const result = await submitEnquiry(deps, raw, {
      ip: await clientIp(),
      source: "website_form",
      spamCheck: true,
      rateLimit: true,
    });
    if (!result.ok) return { errors: result.errors };
    if (!result.spam && !result.alreadyStored) {
      const leadId = result.lead.id;
      after(async () => {
        try {
          const later = await getDeps();
          await runPendingSteps(later, leadId, { trigger: "submit" });
        } catch (error) {
          console.error("Lead workflow failed", error);
        }
      });
    }
    redirect(`/enquiry/thanks?ref=${encodeURIComponent(result.lead.leadNo)}`);
  } catch (error) {
    if (redirectError(error)) throw error;
    console.error(error);
    return {
      errors: {
        form: `We couldn't save your enquiry. Please call the studio on ${STUDIO_PHONE}.`,
      },
    };
  }
}

export async function loginAction(
  _prev: { error: string },
  formData: FormData,
): Promise<{ error: string }> {
  try {
    await signIn("credentials", {
      email: String(formData.get("email") ?? ""),
      password: String(formData.get("password") ?? ""),
      redirectTo: "/app",
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return { error: "Email or password is not recognised." };
    }
    throw error;
  }
  return { error: "" };
}

export async function signOutAction() {
  await signOut({ redirectTo: "/login" });
}

export async function moveStageAction(
  leadId: string,
  status: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const actor = await requireWriter();
    if (!PIPELINE_STATUSES.includes(status as PipelineStatus)) {
      return { ok: false, error: "Unknown stage." };
    }
    const deps = await getDeps();
    await changeStage(deps, actor, leadId, status as PipelineStatus);
    return { ok: true };
  } catch (error) {
    if (redirectError(error)) throw error;
    return { ok: false, error: errorMessage(error, "Couldn't update the stage.") };
  }
}

export async function assignOwnerAction(
  leadId: string,
  ownerId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const actor = await requireWriter();
    const deps = await getDeps();
    await assignOwner(deps, actor, leadId, ownerId || null);
    return { ok: true };
  } catch (error) {
    if (redirectError(error)) throw error;
    return { ok: false, error: errorMessage(error, "Couldn't change the owner.") };
  }
}

export async function logTouchAction(
  _prev: { error: string; saved: boolean },
  formData: FormData,
): Promise<{ error: string; saved: boolean }> {
  const parsed = touchSchema.safeParse({
    leadId: String(formData.get("leadId") ?? ""),
    type: String(formData.get("type") ?? "note"),
    summary: String(formData.get("summary") ?? ""),
    completeFollowUp: formData.get("completeFollowUp") === "on",
    nextFollowUpAt: String(formData.get("nextFollowUpAt") ?? ""),
  });
  if (!parsed.success) {
    return { error: fieldErrors(parsed.error).summary || "Check the note and try again.", saved: false };
  }
  const next = parsed.data.nextFollowUpAt
    ? pktLocalInputToDate(parsed.data.nextFollowUpAt)
    : null;
  if (parsed.data.nextFollowUpAt && !next) {
    return { error: "Enter a valid follow-up time.", saved: false };
  }
  try {
    const actor = await requireWriter();
    const deps = await getDeps();
    await logTouch(deps, actor, {
      leadId: parsed.data.leadId,
      type: parsed.data.type,
      summary: parsed.data.summary,
      completeFollowUp: parsed.data.completeFollowUp,
      nextFollowUpAt: next,
    });
    return { error: "", saved: true };
  } catch (error) {
    if (redirectError(error)) throw error;
    return { error: errorMessage(error, "Couldn't save that note."), saved: false };
  }
}

export async function updateDetailsAction(
  _prev: { error: string },
  formData: FormData,
): Promise<{ error: string }> {
  const leadId = String(formData.get("leadId") ?? "");
  const raw = {
    name: String(formData.get("name") ?? ""),
    email: String(formData.get("email") ?? ""),
    phone: String(formData.get("phone") ?? ""),
    company: String(formData.get("company") ?? ""),
    service: String(formData.get("service") ?? ""),
    budget: String(formData.get("budget") ?? ""),
    message: String(formData.get("message") ?? ""),
    preferredContactTime: String(formData.get("preferredContactTime") ?? ""),
  };
  try {
    const actor = await requireWriter();
    const deps = await getDeps();
    const settings = await deps.settings.get();
    const parsed = enquirySchema(settings.services).safeParse({
      ...raw,
      honeypot: "",
      submittedAt: Date.now() - 10_000,
      idempotencyKey: "550e8400-e29b-41d4-a716-446655440000",
    });
    if (!parsed.success) {
      const errors = fieldErrors(parsed.error);
      return { error: errors.name || errors.email || errors.message || errors.service || "Check the details." };
    }
    await updateLeadDetails(deps, actor, leadId, {
      name: parsed.data.name,
      email: parsed.data.email,
      phone: parsed.data.phone,
      company: parsed.data.company,
      service: parsed.data.service,
      budget: parsed.data.budget,
      message: parsed.data.message,
      preferredContactTime: parsed.data.preferredContactTime,
    });
  } catch (error) {
    if (redirectError(error)) throw error;
    return { error: errorMessage(error, "Couldn't save the details.") };
  }
  redirect(`/app/leads/${leadId}?notice=details-updated`);
}

export async function createManualLeadAction(
  _prev: { errors: Record<string, string> },
  formData: FormData,
): Promise<{ errors: Record<string, string> }> {
  const raw = {
    name: String(formData.get("name") ?? ""),
    email: String(formData.get("email") ?? ""),
    phone: String(formData.get("phone") ?? ""),
    company: String(formData.get("company") ?? ""),
    service: String(formData.get("service") ?? ""),
    budget: String(formData.get("budget") ?? ""),
    message: String(formData.get("message") ?? ""),
    preferredContactTime: String(formData.get("preferredContactTime") ?? ""),
    idempotencyKey: String(formData.get("idempotencyKey") ?? ""),
  };
  const parsed = manualLeadSchema.safeParse(raw);
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  try {
    await requireWriter();
    const deps = await getDeps();
    const settings = await deps.settings.get();
    if (!settings.services.includes(parsed.data.service)) {
      return { errors: { service: "Choose a service." } };
    }
    const result = await submitEnquiry(
      deps,
      {
        ...parsed.data,
        honeypot: "",
        submittedAt: Date.now() - 10_000,
      },
      { ip: "staff", source: "manual", spamCheck: false, rateLimit: false },
    );
    if (!result.ok) return { errors: result.errors };
    if (!result.alreadyStored) {
      await runPendingSteps(deps, result.lead.id, { trigger: "manual" });
    }
    redirect(`/app/leads/${result.lead.id}?notice=lead-added`);
  } catch (error) {
    if (redirectError(error)) throw error;
    return { errors: { form: errorMessage(error, "Couldn't save the lead.") } };
  }
}

export async function completeFollowUpAction(formData: FormData) {
  const id = String(formData.get("followUpId") ?? "");
  const outcome = String(formData.get("outcome") ?? "");
  const returnTo = String(formData.get("returnTo") ?? "/app/follow-ups");
  try {
    const actor = await requireWriter();
    const deps = await getDeps();
    await completeFollowUp(deps, actor, id, outcome);
  } catch (error) {
    if (redirectError(error)) throw error;
    if (error instanceof AppError) redirect(`${returnTo}?notice=`);
    throw error;
  }
  redirect(`${returnTo}${returnTo.includes("?") ? "&" : "?"}notice=follow-up-done`);
}

export async function rescheduleFollowUpAction(formData: FormData) {
  const id = String(formData.get("followUpId") ?? "");
  const date = pktDateInputToDate(String(formData.get("due") ?? ""));
  const returnTo = String(formData.get("returnTo") ?? "/app/follow-ups");
  if (!date) redirect(returnTo);
  const actor = await requireWriter();
  const deps = await getDeps();
  await rescheduleFollowUp(deps, actor, id, date);
  redirect(`${returnTo}${returnTo.includes("?") ? "&" : "?"}notice=follow-up-moved`);
}

export async function retryStepAction(formData: FormData) {
  const leadId = String(formData.get("leadId") ?? "");
  const step = String(formData.get("step") ?? "") as WorkflowStepName;
  const actor = await requireWriter();
  if (!SIDE_STEPS.includes(step as (typeof SIDE_STEPS)[number])) {
    redirect(`/app/leads/${leadId}`);
  }
  const deps = await getDeps();
  await retryLeadStep(deps, actor, leadId, step);
  redirect(`/app/leads/${leadId}?notice=retry-ok`);
}

export async function retryAllAction() {
  const actor = await requireWriter();
  const deps = await getDeps();
  await retryOutstanding(deps, actor, "retry");
  redirect("/app/automation?notice=retries-ok");
}

export async function saveSettingsAction(formData: FormData) {
  await requireAdmin();
  const parsed = settingsSchema.safeParse({
    defaultOwnerId: String(formData.get("defaultOwnerId") ?? ""),
    firstFollowUpBusinessDays: String(formData.get("firstFollowUpBusinessDays") ?? ""),
    notifyEmails: String(formData.get("notifyEmails") ?? ""),
    services: String(formData.get("services") ?? ""),
  });
  if (!parsed.success) redirect("/app/settings");
  let notifyEmails: string[];
  let services: string[];
  try {
    notifyEmails = parseNotifyEmails(parsed.data.notifyEmails);
    services = parseServices(parsed.data.services);
  } catch {
    redirect("/app/settings");
  }
  await connectDB();
  const ownerId = parsed.data.defaultOwnerId;
  if (ownerId) {
    const owner = await UserModel.findById(ownerId).lean();
    if (!owner) redirect("/app/settings");
  }
  await SettingsModel.updateOne(
    { _id: "singleton" },
    {
      $set: {
        defaultOwnerId: ownerId || null,
        firstFollowUpBusinessDays: parsed.data.firstFollowUpBusinessDays,
        notifyEmails,
        services,
      },
    },
    { upsert: true },
  );
  redirect("/app/settings?notice=settings-saved");
}

export async function addUserAction(formData: FormData) {
  await requireAdmin();
  const parsed = userSchema.safeParse({
    name: String(formData.get("name") ?? ""),
    email: String(formData.get("email") ?? ""),
    role: String(formData.get("role") ?? ""),
    password: String(formData.get("password") ?? ""),
  });
  if (!parsed.success) redirect("/app/settings");
  await connectDB();
  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  try {
    await UserModel.create({
      name: parsed.data.name,
      email: parsed.data.email.toLowerCase(),
      role: parsed.data.role,
      passwordHash,
      active: true,
    });
  } catch {
    redirect("/app/settings");
  }
  redirect("/app/settings?notice=user-added");
}

export async function updateUserAction(formData: FormData) {
  const actor = await requireAdmin();
  const id = String(formData.get("userId") ?? "");
  const role = String(formData.get("role") ?? "");
  const active = formData.get("active") === "on";
  const password = String(formData.get("password") ?? "");
  if (!z.enum(["admin", "sales", "viewer"]).safeParse(role).success) redirect("/app/settings");
  await connectDB();
  if (id === actor.id && (!active || role !== "admin")) {
    const admins = await UserModel.countDocuments({ role: "admin", active: true, _id: { $ne: id } });
    if (admins === 0) redirect("/app/settings");
  }
  const patch: Record<string, unknown> = { role, active };
  if (password) {
    if (password.length < 8) redirect("/app/settings");
    patch.passwordHash = await bcrypt.hash(password, 10);
  }
  await UserModel.updateOne({ _id: id }, { $set: patch });
  redirect("/app/settings?notice=user-updated");
}

export async function resetDemoAction(formData: FormData) {
  await requireAdmin();
  if (String(formData.get("confirm") ?? "") !== "yes") redirect("/app/settings");
  await connectDB();
  await seedDemo();
  redirect("/app?notice=demo-reset");
}
