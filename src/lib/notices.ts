export const NOTICES: Record<string, string> = {
  "call-logged": "Call logged.",
  "email-logged": "Email logged.",
  "meeting-logged": "Meeting logged.",
  "note-added": "Note added.",
  "stage-updated": "Stage updated.",
  "owner-updated": "Owner updated.",
  "details-updated": "Details updated.",
  "retry-ok": "Step retried.",
  "retries-ok": "Failed steps retried.",
  "settings-saved": "Settings saved.",
  "demo-reset": "Demo data restored.",
  "follow-up-done": "Follow-up marked done.",
  "follow-up-moved": "Follow-up rescheduled.",
  "user-added": "Team member added.",
  "user-updated": "Team member updated.",
  "lead-added": "Lead saved.",
};

export function noticeText(code: string | undefined): string | null {
  if (!code) return null;
  return NOTICES[code] ?? null;
}

export function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}
