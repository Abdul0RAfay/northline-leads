import { z } from "zod";
import { BUDGETS } from "@/lib/constants";

export function fieldErrors(error: z.ZodError): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path[0];
    const name = typeof key === "string" ? key : "form";
    if (!errors[name]) errors[name] = issue.message;
  }
  return errors;
}

const phone = z
  .string()
  .trim()
  .max(40)
  .refine(
    (value) => value === "" || (value.match(/\d/g)?.length ?? 0) >= 7,
    { error: "Enter a phone number with at least 7 digits." },
  );

export function enquirySchema(services: readonly string[]) {
  return z.object({
    name: z
      .string()
      .trim()
      .min(2, { error: "Enter the full name." })
      .max(80, { error: "Name is too long." }),
    email: z.email({ error: "Enter a valid email." }),
    phone,
    company: z.string().trim().max(120, { error: "Company name is too long." }),
    service: z.string().trim().refine((value) => services.includes(value), {
      error: "Choose a service.",
    }),
    budget: z.string().trim().refine((value) => value === "" || (BUDGETS as readonly string[]).includes(value), {
      error: "Choose a budget range.",
    }),
    message: z
      .string()
      .trim()
      .min(20, { error: "Say a little more about the project (at least 20 characters)." })
      .max(2000, { error: "Message is too long." }),
    preferredContactTime: z.string().trim().max(80),
    honeypot: z.string().optional().default(""),
    submittedAt: z.coerce.number(),
    idempotencyKey: z.uuid({ error: "Reload the page and submit the form again." }),
  });
}

export type EnquiryInput = z.infer<ReturnType<typeof enquirySchema>>;

export const manualLeadSchema = z.object({
  name: z.string().trim().min(2, { error: "Enter the full name." }).max(80),
  email: z.email({ error: "Enter a valid email." }),
  phone,
  company: z.string().trim().max(120),
  service: z.string().trim().min(1, { error: "Choose a service." }),
  budget: z.string().trim(),
  message: z
    .string()
    .trim()
    .min(20, { error: "Say a little more about the project (at least 20 characters)." })
    .max(2000),
  preferredContactTime: z.string().trim().max(80),
  idempotencyKey: z.uuid(),
});

export const touchSchema = z.object({
  leadId: z.string().min(1),
  type: z.enum(["call", "email", "meeting", "note"]),
  summary: z.string().trim().min(2, { error: "Write a short note about what happened." }).max(1000),
  completeFollowUp: z.boolean(),
  nextFollowUpAt: z.string().trim(),
});

export const settingsSchema = z.object({
  defaultOwnerId: z.string().trim(),
  firstFollowUpBusinessDays: z.coerce
    .number()
    .int()
    .min(1, { error: "Use at least 1 business day." })
    .max(10, { error: "Use 10 business days or fewer." }),
  notifyEmails: z
    .string()
    .trim()
    .min(1, { error: "Add at least one notification address." }),
  services: z.string().trim().min(1, { error: "Add at least one service." }),
});

export const userSchema = z.object({
  name: z.string().trim().min(2, { error: "Enter a name." }).max(80),
  email: z.email({ error: "Enter a valid email." }),
  role: z.enum(["admin", "sales", "viewer"]),
  password: z.string().min(8, { error: "Use at least 8 characters." }).max(100),
});

export function parseNotifyEmails(value: string): string[] {
  const emails = value
    .split(/[\n,;]+/)
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  for (const email of emails) {
    if (!z.email().safeParse(email).success) {
      throw new Error(`"${email}" is not a valid email.`);
    }
  }
  if (emails.length === 0) throw new Error("Add at least one notification address.");
  return [...new Set(emails)];
}

export function parseServices(value: string): string[] {
  const services = value
    .split(/\n+/)
    .map((item) => item.trim())
    .filter(Boolean);
  if (services.length === 0) throw new Error("Add at least one service.");
  if (services.length > 20) throw new Error("Keep the service list to 20 lines.");
  if (services.some((service) => service.length > 60)) {
    throw new Error("Each service name should be 60 characters or fewer.");
  }
  return [...new Set(services)];
}
