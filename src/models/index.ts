import mongoose, { Schema, type InferSchemaType, type Types } from "mongoose";

/**
 * Activities, follow-ups, outbox rows, and automation runs are separate
 * collections because they are read on their own screens and grow without a
 * fixed bound. Workflow state stays on the lead: five steps, always loaded
 * with the lead, and updated atomically with it.
 * A `needsWorkflow` flag is the retry index, instead of four indexes on
 * nested step statuses that the cron would scan with $or.
 */

const stepSchema = new Schema(
  {
    status: {
      type: String,
      enum: ["pending", "done", "failed", "skipped"],
      required: true,
    },
    mode: { type: String, default: null },
    attempts: { type: Number, default: 0 },
    lastError: { type: String, default: null },
    lastTriedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    externalRef: { type: String, default: null },
  },
  { _id: false },
);

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ["admin", "sales", "viewer"], required: true },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

const leadSchema = new Schema(
  {
    leadNo: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, default: "" },
    company: { type: String, default: "" },
    service: { type: String, required: true },
    budget: { type: String, default: "" },
    message: { type: String, required: true },
    preferredContactTime: { type: String, default: "" },
    source: { type: String, enum: ["website_form", "manual"], required: true },
    pipelineStatus: {
      type: String,
      enum: ["new", "contacted", "qualified", "won", "lost"],
      required: true,
    },
    ownerId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    nextFollowUpAt: { type: Date, default: null },
    duplicateOfLeadId: { type: Schema.Types.ObjectId, ref: "Lead", default: null },
    spam: { type: Boolean, default: false },
    idempotencyKey: { type: String, required: true, unique: true },
    workflow: {
      saved: { type: stepSchema, required: true },
      sheet: { type: stepSchema, required: true },
      notification: { type: stepSchema, required: true },
      confirmation: { type: stepSchema, required: true },
      followUp: { type: stepSchema, required: true },
    },
    sheetRow: { type: Number, default: null },
    needsWorkflow: { type: Boolean, default: false },
  },
  { timestamps: true },
);

leadSchema.index({ email: 1, createdAt: -1 });
leadSchema.index({ spam: 1, pipelineStatus: 1, createdAt: -1 });
leadSchema.index({ spam: 1, createdAt: -1 });
leadSchema.index({ ownerId: 1, createdAt: -1 });
leadSchema.index({ needsWorkflow: 1, spam: 1 });

const followUpSchema = new Schema(
  {
    leadId: { type: Schema.Types.ObjectId, ref: "Lead", required: true },
    title: { type: String, required: true },
    type: { type: String, enum: ["call", "email", "meeting", "other"], required: true },
    dueAt: { type: Date, required: true },
    status: { type: String, enum: ["open", "done", "cancelled"], default: "open" },
    assignedTo: { type: Schema.Types.ObjectId, ref: "User", default: null },
    outcome: { type: String, default: "" },
    completedAt: { type: Date, default: null },
    auto: { type: Boolean, default: false },
    dedupeKey: { type: String },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

followUpSchema.index({ leadId: 1, dueAt: 1 });
followUpSchema.index({ status: 1, dueAt: 1 });
followUpSchema.index({ dedupeKey: 1 }, { unique: true, sparse: true });

const activitySchema = new Schema(
  {
    leadId: { type: Schema.Types.ObjectId, ref: "Lead", required: true },
    actorId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    type: { type: String, required: true },
    summary: { type: String, required: true },
    meta: { type: Schema.Types.Mixed, default: {} },
    createdAt: { type: Date, default: () => new Date() },
  },
  { timestamps: false },
);

activitySchema.index({ createdAt: -1 });
activitySchema.index({ leadId: 1, createdAt: -1 });

const outboxSchema = new Schema(
  {
    leadId: { type: Schema.Types.ObjectId, ref: "Lead", required: true },
    kind: { type: String, enum: ["team_notification", "visitor_confirmation"], required: true },
    to: { type: [String], required: true },
    subject: { type: String, required: true },
    html: { type: String, required: true },
    text: { type: String, required: true },
    status: { type: String, enum: ["sent", "logged", "failed"], required: true },
    provider: { type: String, required: true },
    error: { type: String, default: null },
    sendKey: { type: String, required: true, unique: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

outboxSchema.index({ createdAt: -1 });
outboxSchema.index({ leadId: 1 });

const runSchema = new Schema(
  {
    leadId: { type: Schema.Types.ObjectId, ref: "Lead", required: true },
    step: { type: String, required: true },
    trigger: { type: String, enum: ["submit", "retry", "cron", "manual"], required: true },
    result: { type: String, enum: ["done", "failed", "skipped"], required: true },
    mode: { type: String, default: null },
    durationMs: { type: Number, default: 0 },
    error: { type: String, default: null },
    createdAt: { type: Date, default: () => new Date() },
  },
  { timestamps: false },
);

runSchema.index({ createdAt: -1 });
runSchema.index({ leadId: 1, createdAt: -1 });

const settingsSchema = new Schema(
  {
    _id: { type: String, default: "singleton" },
    defaultOwnerId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    firstFollowUpBusinessDays: { type: Number, default: 1 },
    notifyEmails: { type: [String], default: [] },
    services: { type: [String], default: [] },
  },
  { timestamps: false },
);

const sheetRowSchema = new Schema(
  {
    leadId: { type: Schema.Types.ObjectId, ref: "Lead", required: true, unique: true },
    leadNo: { type: String, required: true },
    rowNumber: { type: Number, required: true },
    values: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true },
);

sheetRowSchema.index({ rowNumber: 1 });

const counterSchema = new Schema({
  _id: { type: String, required: true },
  seq: { type: Number, required: true },
});

const rateLimitSchema = new Schema({
  key: { type: String, required: true, unique: true },
  hits: { type: [Date], default: [] },
});

export type UserDoc = InferSchemaType<typeof userSchema> & { _id: Types.ObjectId };
export type LeadDoc = InferSchemaType<typeof leadSchema> & { _id: Types.ObjectId };

export const UserModel = mongoose.models.User || mongoose.model("User", userSchema);
export const LeadModel = mongoose.models.Lead || mongoose.model("Lead", leadSchema);
export const FollowUpModel =
  mongoose.models.FollowUp || mongoose.model("FollowUp", followUpSchema);
export const ActivityModel =
  mongoose.models.Activity || mongoose.model("Activity", activitySchema);
export const OutboxModel = mongoose.models.Outbox || mongoose.model("Outbox", outboxSchema);
export const RunModel = mongoose.models.AutomationRun || mongoose.model("AutomationRun", runSchema);
export const SettingsModel =
  mongoose.models.Settings || mongoose.model("Settings", settingsSchema);
export const SheetRowModel =
  mongoose.models.SheetRow || mongoose.model("SheetRow", sheetRowSchema);
export const CounterModel = mongoose.models.Counter || mongoose.model("Counter", counterSchema);
export const RateLimitModel =
  mongoose.models.RateLimit || mongoose.model("RateLimit", rateLimitSchema);
