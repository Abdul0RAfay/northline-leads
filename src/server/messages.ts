import type { Lead } from "@/server/domain";
import { formatPktDateTime, sourceLabel, statusLabel } from "@/lib/format";

function row(label: string, value: string): string {
  const safe = escapeHtml(value || "—");
  return `<tr><td style="padding:4px 12px 4px 0;color:#5e5e58;vertical-align:top">${escapeHtml(label)}</td><td style="padding:4px 0">${safe}</td></tr>`;
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function teamNotification(lead: Lead, appUrl: string, repeatOf: string | null) {
  const link = `${appUrl}/app/leads/${lead.id}`;
  const subject = repeatOf
    ? `Repeat enquiry from ${lead.name}`
    : `New enquiry from ${lead.name}`;
  const intro = repeatOf
    ? `${lead.name} sent another enquiry. It is linked to ${repeatOf}.`
    : `${lead.name} sent an enquiry from the website.`;
  const html = `<div style="font-family:Helvetica,Arial,sans-serif;color:#1a1a18;font-size:14px;line-height:1.45">
<p>${escapeHtml(intro)}</p>
<table style="border-collapse:collapse">${row("Reference", lead.leadNo)}${row("Email", lead.email)}${row("Phone", lead.phone)}${row("Company", lead.company)}${row("Service", lead.service)}${row("Budget", lead.budget)}${row("Preferred time", lead.preferredContactTime)}${row("Message", lead.message)}</table>
<p><a href="${escapeHtml(link)}">Open ${escapeHtml(lead.leadNo)}</a></p>
</div>`;
  const text = [
    intro,
    `Reference: ${lead.leadNo}`,
    `Email: ${lead.email}`,
    `Phone: ${lead.phone || "—"}`,
    `Company: ${lead.company || "—"}`,
    `Service: ${lead.service}`,
    `Budget: ${lead.budget || "—"}`,
    `Preferred time: ${lead.preferredContactTime || "—"}`,
    `Message: ${lead.message}`,
    `Open: ${link}`,
  ].join("\n");
  return { subject, html, text };
}

export function visitorConfirmation(lead: Lead) {
  const subject = "We received your enquiry";
  const text = [
    `Hello ${lead.name},`,
    "",
    `Northline Interiors has your enquiry. The reference is ${lead.leadNo}.`,
    "Someone from the studio will contact you within one business day.",
    lead.preferredContactTime
      ? `You asked to be contacted: ${lead.preferredContactTime}.`
      : "",
    "",
    "Northline Interiors, DHA Phase 6, Karachi",
  ]
    .filter(Boolean)
    .join("\n");
  const html = `<div style="font-family:Helvetica,Arial,sans-serif;color:#1a1a18;font-size:14px;line-height:1.5">
<p>Hello ${escapeHtml(lead.name)},</p>
<p>Northline Interiors has your enquiry. The reference is <strong>${escapeHtml(lead.leadNo)}</strong>.</p>
<p>Someone from the studio will contact you within one business day.</p>
${lead.preferredContactTime ? `<p>You asked to be contacted: ${escapeHtml(lead.preferredContactTime)}.</p>` : ""}
<p style="color:#5e5e58">Northline Interiors, DHA Phase 6, Karachi</p>
</div>`;
  return { subject, html, text };
}

export function sheetActivitySummary(lead: Lead, mode: string): string {
  if (mode === "google") return `Sheet row synced for ${lead.leadNo}`;
  if (mode === "webhook") return `Sheet webhook accepted ${lead.leadNo}`;
  return `Sheet row recorded in the in-app sheet for ${lead.leadNo}`;
}

export function deliveryLabel(mode: string): "logged" | "sent" {
  return mode === "logged" ? "logged" : "sent";
}

export function notificationSummary(kind: "team" | "visitor", mode: string, to: string): string {
  const destination = kind === "team" ? "Team notification" : "Visitor confirmation";
  if (mode === "logged") return `${destination} logged for ${to}`;
  return `${destination} sent to ${to}`;
}

export function receivedLine(lead: Lead): string {
  return `${formatPktDateTime(lead.createdAt)} · ${sourceLabel(lead.source)} · ${statusLabel(lead.pipelineStatus)}`;
}
