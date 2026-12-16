import type { WorkflowStepName } from "@/lib/constants";
import type { WorkflowStep } from "@/server/domain";

export function checklistLabel(name: WorkflowStepName, step: WorkflowStep): string {
  if (step.status === "pending") return "Pending";
  if (step.status === "skipped") return "Skipped";
  if (step.status === "failed") return step.lastError ? `Failed — ${step.lastError}` : "Failed";
  if (name === "saved") return "Done";
  if (name === "sheet" && step.mode === "in_app") return "Done · in-app sheet";
  if (name === "sheet" && step.mode === "google") return "Synced to Google Sheets";
  if (name === "sheet" && step.mode === "webhook") return "Synced via webhook";
  if ((name === "notification" || name === "confirmation") && step.mode === "logged") {
    return "Logged in Outbox";
  }
  if (name === "notification" || name === "confirmation") return "Sent";
  if (name === "followUp") return "Created";
  return "Done";
}

export function activityTypeLabel(type: string, meta: Record<string, string> = {}): string {
  if (type === "notification_sent" && meta.delivery === "logged") return "Notification logged";
  switch (type) {
    case "enquiry_received":
      return "Enquiry";
    case "call":
      return "Call";
    case "email":
      return "Email";
    case "meeting":
      return "Meeting";
    case "note":
      return "Note";
    case "stage_changed":
      return "Stage";
    case "owner_changed":
      return "Owner";
    case "follow_up_done":
      return "Follow-up";
    case "sheet_synced":
      return "Sheet";
    case "notification_sent":
      return "Notification sent";
    case "step_failed":
      return "Automation";
    case "step_retried":
      return "Retry";
    default:
      return "Activity";
  }
}
