import type { PipelineStatus } from "@/lib/constants";
import { pktParts } from "@/lib/business-days";

const pktDateTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Karachi",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const pktDay = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Karachi",
  day: "numeric",
  month: "short",
});

const pktDayTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Karachi",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function formatPktDateTime(date: Date): string {
  return pktDateTime.format(date).replace(",", "");
}

export function formatPktDay(date: Date): string {
  return pktDay.format(date);
}

export function formatPktDayTime(date: Date): string {
  return pktDayTime.format(date).replace(",", "");
}

export function formatPktLong(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Karachi",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

export function statusLabel(status: PipelineStatus): string {
  switch (status) {
    case "new":
      return "New";
    case "contacted":
      return "Contacted";
    case "qualified":
      return "Qualified";
    case "won":
      return "Won";
    case "lost":
      return "Lost";
  }
}

export function sourceLabel(source: "website_form" | "manual"): string {
  return source === "website_form" ? "Website form" : "Manual";
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((part) => part[0]?.toUpperCase() ?? "").join("");
}

export function roleLabel(role: "admin" | "sales" | "viewer"): string {
  switch (role) {
    case "admin":
      return "Admin";
    case "sales":
      return "Sales";
    case "viewer":
      return "Viewer";
  }
}

export function stepLabel(step: string): string {
  switch (step) {
    case "saved":
      return "Saved";
    case "sheet":
      return "Sheet row";
    case "notification":
      return "Team notification";
    case "confirmation":
      return "Visitor confirmation";
    case "followUp":
      return "Follow-up";
    default:
      return step;
  }
}

export function isOverdue(dueAt: Date, now: Date): boolean {
  return dueAt.getTime() < now.getTime();
}

export function pktDateKey(date: Date): string {
  const parts = pktParts(date);
  const month = String(parts.month + 1).padStart(2, "0");
  const day = String(parts.day).padStart(2, "0");
  return `${parts.year}-${month}-${day}`;
}
