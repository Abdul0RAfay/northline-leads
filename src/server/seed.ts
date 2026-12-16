import bcrypt from "bcryptjs";
import { addPktDays } from "@/lib/business-days";
import {
  DEFAULT_NOTIFY_EMAIL,
  DEFAULT_SERVICES,
  DEMO_PASSWORD,
  type PipelineStatus,
} from "@/lib/constants";
import { blankStep } from "@/server/engine";
import { buildSheetValues } from "@/lib/sheet";
import { teamNotification, visitorConfirmation } from "@/server/messages";
import type { Lead, Workflow, WorkflowStep } from "@/server/domain";
import {
  ActivityModel,
  CounterModel,
  FollowUpModel,
  LeadModel,
  OutboxModel,
  RateLimitModel,
  RunModel,
  SettingsModel,
  SheetRowModel,
  UserModel,
} from "@/models";

type OwnerKey = "sara" | "hina";

type Spec = {
  leadNo: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  service: string;
  budget: string;
  message: string;
  preferred: string;
  source: "website_form" | "manual";
  status: PipelineStatus;
  owner: OwnerKey;
  ageDays: number;
  follow: "overdue" | "today" | "upcoming" | "done";
  sheetFailed?: boolean;
  call?: string;
  extra?: string;
};

const SPECS: Spec[] = [
  {
    leadNo: "NL-1059",
    name: "Ayesha Siddiqui",
    email: "ayesha.siddiqui@gmail.com",
    phone: "0300 8241190",
    company: "Siddiqui Residence",
    service: "Full home interior",
    budget: "PKR 2.5–4M",
    message:
      "We bought a house in DHA Phase 6 and want the ground floor done before we move in March. Living, dining, and a small study. Civil work is already with a contractor.",
    preferred: "Weekday mornings",
    source: "website_form",
    status: "new",
    owner: "sara",
    ageDays: 2,
    follow: "overdue",
  },
  {
    leadNo: "NL-1058",
    name: "Bilal Ahmed",
    email: "bilal.ahmed@ahmedco.pk",
    phone: "0321 5540198",
    company: "Ahmed Apartment, Clifton",
    service: "Kitchen and wardrobes",
    budget: "PKR 800k–1.5M",
    message:
      "The kitchen is a galley, about 11 feet. We want new carcasses, a stone top, and wardrobes in the two bedrooms. Happy to phase the bedrooms if the kitchen runs over.",
    preferred: "After 6pm",
    source: "website_form",
    status: "new",
    owner: "sara",
    ageDays: 0,
    follow: "today",
  },
  {
    leadNo: "NL-1057",
    name: "Fatima Noor",
    email: "fatima.noor@outlook.com",
    phone: "",
    company: "",
    service: "Single room",
    budget: "Under PKR 800k",
    message:
      "Just the parents' bedroom in PECHS. Built-in wardrobe, a quieter colour than what is there now, and new side tables. We are not doing the rest of the flat.",
    preferred: "WhatsApp is fine",
    source: "website_form",
    status: "new",
    owner: "sara",
    ageDays: 3,
    follow: "upcoming",
  },
  {
    leadNo: "NL-1056",
    name: "Tariq Sattar",
    email: "tariq.sattar@sattar.pk",
    phone: "0301 7782210",
    company: "Sattar House",
    service: "Full home interior",
    budget: "PKR 4–7M",
    message:
      "A 500 square yard house in Bahria Town. We want drawings for the whole house but will build the ground floor first. Please call before visiting; the guard has a list.",
    preferred: "Tuesday or Wednesday",
    source: "website_form",
    status: "new",
    owner: "sara",
    ageDays: 4,
    follow: "upcoming",
    sheetFailed: true,
  },
  {
    leadNo: "NL-1055",
    name: "Hassan Raza",
    email: "hassan.raza@razaco.pk",
    phone: "021 35884410",
    company: "Raza & Co.",
    service: "Office fit-out",
    budget: "PKR 4–7M",
    message:
      "We are taking the 4th floor of a building on I.I. Chundrigar Road. About 2,200 square feet, 18 desks, two cabins, and a small meeting room. Lease starts in April.",
    preferred: "Office hours",
    source: "website_form",
    status: "contacted",
    owner: "sara",
    ageDays: 8,
    follow: "upcoming",
    call: "Called Hassan. He wants a furniture plan before he signs the fit-out quote.",
  },
  {
    leadNo: "NL-1054",
    name: "Maria Iqbal",
    email: "maria.iqbal@gmail.com",
    phone: "0302 4419088",
    company: "Iqbal House, DHA",
    service: "Full home interior",
    budget: "PKR 4–7M",
    message:
      "Full house, but the drawing room and dining are the urgent rooms. We host a lot. Please look at the existing walnut doors before suggesting a new finish.",
    preferred: "Late afternoon",
    source: "website_form",
    status: "contacted",
    owner: "hina",
    ageDays: 9,
    follow: "today",
    call: "Site visit done. Drawing room has a low beam they had not mentioned.",
  },
  {
    leadNo: "NL-1053",
    name: "Usman Ali",
    email: "usman.ali@yahoo.com",
    phone: "0345 2201984",
    company: "",
    service: "Kitchen and wardrobes",
    budget: "PKR 800k–1.5M",
    message:
      "Wardrobes for three rooms in a flat in Gulshan. No kitchen. The carpenter they used last year left the shutters out of square, so they want someone else.",
    preferred: "Friday",
    source: "website_form",
    status: "contacted",
    owner: "sara",
    ageDays: 7,
    follow: "overdue",
    call: "Left a voicemail. Wife asked us to call back after Asr.",
  },
  {
    leadNo: "NL-1052",
    name: "Farhan Jameel",
    email: "farhan@jameelholdings.com",
    phone: "0300 1122334",
    company: "Jameel Holdings",
    service: "Full home interior",
    budget: "PKR 7M and above",
    message:
      "New house in DHA Phase 8, still at grey structure. We want the studio involved before the plaster so the ceiling details are not an afterthought.",
    preferred: "Email first",
    source: "website_form",
    status: "contacted",
    owner: "hina",
    ageDays: 11,
    follow: "upcoming",
    call: "Hina spoke to Farhan. He will send the architect's PDF this week.",
  },
  {
    leadNo: "NL-1051",
    name: "Mehwish Tariq",
    email: "mehwish.tariq@gmail.com",
    phone: "0334 9081726",
    company: "",
    service: "Kitchen and wardrobes",
    budget: "PKR 1.5–2.5M",
    message:
      "Kitchen and a crockery unit in a house in North Nazimabad. We cook every day, so the hob and the prep length matter more than the look of the shutters.",
    preferred: "Mornings",
    source: "website_form",
    status: "contacted",
    owner: "sara",
    ageDays: 6,
    follow: "overdue",
    call: "Measured the kitchen. She is comparing us with one other joiner.",
  },
  {
    leadNo: "NL-1050",
    name: "Sana Javed",
    email: "sana.javed@javed.pk",
    phone: "0322 6671904",
    company: "Javed Residence",
    service: "Kitchen and wardrobes",
    budget: "PKR 1.5–2.5M",
    message:
      "Kitchen, utility, and the children's wardrobes. The budget is firm at the lower end. We can phase the children's rooms into a second invoice.",
    preferred: "Any weekday",
    source: "website_form",
    status: "qualified",
    owner: "sara",
    ageDays: 14,
    follow: "upcoming",
    call: "Quotation sent. She accepted the kitchen and asked to hold the wardrobes.",
    extra: "Budget is firm. Phase the bedrooms.",
  },
  {
    leadNo: "NL-1049",
    name: "Kamran Shah",
    email: "kamran.shah@shahlogistics.com",
    phone: "021 34301190",
    company: "Shah Logistics",
    service: "Office fit-out",
    budget: "PKR 7M and above",
    message:
      "Head office move in Korangi. Warehouse stays put. The office is about 4,000 square feet and they want it usable in ten weeks, including loose furniture.",
    preferred: "Morning calls",
    source: "website_form",
    status: "qualified",
    owner: "hina",
    ageDays: 15,
    follow: "today",
    call: "Walkthrough with their admin lead. Power layout is the constraint.",
  },
  {
    leadNo: "NL-1048",
    name: "Zainab Malik",
    email: "zainab.malik@gmail.com",
    phone: "0308 5512094",
    company: "Malik House",
    service: "Full home interior",
    budget: "PKR 2.5–4M",
    message:
      "A house in Mohammad Ali Society. Mostly joinery and paint. They do not want false ceilings in the bedrooms. The drawing room can have one.",
    preferred: "Weekends",
    source: "website_form",
    status: "qualified",
    owner: "sara",
    ageDays: 12,
    follow: "upcoming",
    call: "Second meeting set. She is bringing her brother, who is paying.",
  },
  {
    leadNo: "NL-1047",
    name: "Imran Qureshi",
    email: "imran.qureshi@gmail.com",
    phone: "0333 4102281",
    company: "",
    service: "Single room",
    budget: "Under PKR 800k",
    message:
      "Study room only, in an apartment in PECHS block 2. Desk, shelves, and a daybed. He works from home three days a week.",
    preferred: "Evenings",
    source: "website_form",
    status: "won",
    owner: "sara",
    ageDays: 20,
    follow: "done",
    call: "Deposit received. Drawings issued to the joiner.",
  },
  {
    leadNo: "NL-1046",
    name: "Nadia Farooq",
    email: "nadia.farooq@farooq.pk",
    phone: "0301 9094412",
    company: "Farooq Residence, Bahria",
    service: "Full home interior",
    budget: "PKR 4–7M",
    message:
      "Full home in Bahria Precinct 11. They have already bought the sofa and the dining table, so the joinery has to work around those sizes.",
    preferred: "Afternoons",
    source: "website_form",
    status: "won",
    owner: "hina",
    ageDays: 18,
    follow: "done",
    call: "Contract signed. First joinery workshop date is next month.",
  },
  {
    leadNo: "NL-1045",
    name: "Danish Khan",
    email: "danish.khan@khanclinic.pk",
    phone: "021 35309011",
    company: "Khan Clinic",
    service: "Office fit-out",
    budget: "PKR 1.5–2.5M",
    message:
      "Reception, two consult rooms, and a small store for a clinic in Bahadurabad. They need wipe-down surfaces and a place for the printer that is not the reception desk.",
    preferred: "Before noon",
    source: "manual",
    status: "won",
    owner: "sara",
    ageDays: 16,
    follow: "done",
    call: "Logged from a phone call. Deposit in.",
  },
  {
    leadNo: "NL-1044",
    name: "Adeel Hussain",
    email: "adeel.hussain@gmail.com",
    phone: "0345 7781200",
    company: "Hussain House, PECHS",
    service: "Full home interior",
    budget: "PKR 2.5–4M",
    message:
      "Ground floor of a house in PECHS. Parents live upstairs and are not part of this scope. He wants the TV lounge and the guest room only.",
    preferred: "Saturday",
    source: "website_form",
    status: "won",
    owner: "sara",
    ageDays: 21,
    follow: "done",
    call: "Handover walk done. One shutter to be adjusted.",
  },
  {
    leadNo: "NL-1043",
    name: "Rabia Anwar",
    email: "rabia.anwar@gmail.com",
    phone: "0321 4401987",
    company: "",
    service: "Kitchen and wardrobes",
    budget: "PKR 800k–1.5M",
    message:
      "Kitchen in a rented flat in Gulistan-e-Jauhar. She was clear that the landlord has to approve anything fixed to the wall.",
    preferred: "WhatsApp",
    source: "website_form",
    status: "lost",
    owner: "sara",
    ageDays: 19,
    follow: "done",
    call: "She went with a contractor her cousin uses.",
    extra: "Lost. Landlord approval made the timeline too tight.",
  },
  {
    leadNo: "NL-1042",
    name: "Omar Siddiqui",
    email: "omar.siddiqui@siddiquitextiles.com",
    phone: "021 32550190",
    company: "Siddiqui Textiles",
    service: "Office fit-out",
    budget: "PKR 2.5–4M",
    message:
      "A showroom office behind their shop in Tariq Road. Not the shop floor. Three desks and a sample room with shelves.",
    preferred: "Shop hours",
    source: "manual",
    status: "lost",
    owner: "hina",
    ageDays: 22,
    follow: "done",
    call: "Met at the shop. The ceiling height will not take the lights they wanted.",
    extra: "Lost. They paused the move until next year.",
  },
];

function doneStep(mode: WorkflowStep["mode"], at: Date): WorkflowStep {
  return {
    ...blankStep("done", at),
    mode,
    attempts: 1,
    lastTriedAt: at,
    externalRef: null,
  };
}

function dueFor(spec: Spec, now: Date): Date {
  if (spec.follow === "overdue") return addPktDays(now, -1, 11, 0);
  if (spec.follow === "today") return addPktDays(now, 0, 21, 0);
  if (spec.follow === "upcoming") return addPktDays(now, 3, 17, 0);
  return addPktDays(now, -5, 17, 0);
}

export async function seedDemo(now = new Date()): Promise<{ leads: number }> {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const people = [
    { name: "Hina Merchant", email: "admin@northline.demo", role: "admin" as const },
    { name: "Sara Khan", email: "sara@northline.demo", role: "sales" as const },
    { name: "Omar Farooq", email: "viewer@northline.demo", role: "viewer" as const },
  ];
  const ids: Record<string, string> = {};
  for (const person of people) {
    const doc = await UserModel.findOneAndUpdate(
      { email: person.email },
      {
        $set: {
          name: person.name,
          role: person.role,
          active: true,
          passwordHash,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    ids[person.email] = String(doc._id);
  }
  await UserModel.deleteMany({
    email: { $nin: people.map((person) => person.email) },
  });
  const ownerId: Record<OwnerKey, string> = {
    sara: ids["sara@northline.demo"] ?? "",
    hina: ids["admin@northline.demo"] ?? "",
  };

  await Promise.all([
    LeadModel.deleteMany({}),
    FollowUpModel.deleteMany({}),
    ActivityModel.deleteMany({}),
    OutboxModel.deleteMany({}),
    RunModel.deleteMany({}),
    SheetRowModel.deleteMany({}),
    RateLimitModel.deleteMany({}),
  ]);

  await SettingsModel.updateOne(
    { _id: "singleton" },
    {
      $set: {
        defaultOwnerId: ownerId.sara,
        firstFollowUpBusinessDays: 1,
        notifyEmails: [DEFAULT_NOTIFY_EMAIL],
        services: [...DEFAULT_SERVICES],
      },
    },
    { upsert: true },
  );

  let sheetNumber = 0;
  for (const spec of [...SPECS].reverse()) {
    const createdAt = addPktDays(now, -spec.ageDays, 11, 15);
    const dueAt = dueFor(spec, now);
    const openFollowUp = spec.follow !== "done";
    const workflow: Workflow = {
      saved: doneStep(null, createdAt),
      sheet: spec.sheetFailed
        ? {
            ...blankStep("failed", null),
            mode: "in_app",
            attempts: 2,
            lastError: "The sheet service timed out.",
            lastTriedAt: createdAt,
          }
        : doneStep("in_app", createdAt),
      notification: doneStep("logged", createdAt),
      confirmation: doneStep("logged", createdAt),
      followUp: doneStep(null, createdAt),
    };
    const lead = await LeadModel.create({
      leadNo: spec.leadNo,
      name: spec.name,
      email: spec.email,
      phone: spec.phone,
      company: spec.company,
      service: spec.service,
      budget: spec.budget,
      message: spec.message,
      preferredContactTime: spec.preferred,
      source: spec.source,
      pipelineStatus: spec.status,
      ownerId: ownerId[spec.owner],
      nextFollowUpAt: openFollowUp ? dueAt : null,
      duplicateOfLeadId: null,
      spam: false,
      idempotencyKey: `seed:${spec.leadNo}`,
      workflow,
      sheetRow: spec.sheetFailed ? null : sheetNumber + 1,
      needsWorkflow: Boolean(spec.sheetFailed),
      createdAt,
      updatedAt: createdAt,
    });
    await LeadModel.updateOne(
      { _id: lead._id },
      { $set: { createdAt, updatedAt: createdAt } },
      { timestamps: false },
    );

    await FollowUpModel.create({
      leadId: lead._id,
      title: "First contact",
      type: "call",
      dueAt,
      status: openFollowUp ? "open" : "done",
      assignedTo: ownerId[spec.owner],
      outcome: openFollowUp ? "" : spec.call || "Closed with the lead",
      completedAt: openFollowUp ? null : addPktDays(createdAt, 1, 16, 0),
      auto: true,
      dedupeKey: `first-contact:${String(lead._id)}`,
      createdAt,
    });

    const activities: { type: string; summary: string; at: Date; meta?: Record<string, string> }[] = [
      {
        type: "enquiry_received",
        summary: `Enquiry received from ${spec.name}`,
        at: createdAt,
      },
    ];
    if (spec.sheetFailed) {
      activities.push({
        type: "step_failed",
        summary: "Sheet row failed: The sheet service timed out.",
        at: createdAt,
        meta: { step: "sheet" },
      });
    } else {
      activities.push({
        type: "sheet_synced",
        summary: `Sheet row recorded in the in-app sheet for ${spec.leadNo}`,
        at: createdAt,
        meta: { mode: "in_app" },
      });
    }
    activities.push({
      type: "notification_sent",
      summary: `Team notification logged for ${DEFAULT_NOTIFY_EMAIL}`,
      at: createdAt,
      meta: { delivery: "logged", kind: "team_notification" },
    });
    if (spec.status !== "new") {
      activities.push({
        type: "stage_changed",
        summary: `Stage changed from New to ${spec.status[0]?.toUpperCase()}${spec.status.slice(1)}`,
        at: addPktDays(createdAt, 1, 15, 0),
        meta: { from: "new", to: spec.status },
      });
    }
    if (spec.call) {
      activities.push({
        type: "call",
        summary: spec.call,
        at: addPktDays(createdAt, 1, 16, 30),
      });
    }
    if (spec.extra) {
      activities.push({
        type: "note",
        summary: spec.extra,
        at: addPktDays(createdAt, 2, 12, 0),
      });
    }
    await ActivityModel.insertMany(
      activities.map((item) => ({
        leadId: lead._id,
        actorId: item.type === "enquiry_received" || item.type === "sheet_synced" || item.type === "notification_sent" || item.type === "step_failed"
          ? null
          : ownerId[spec.owner],
        type: item.type,
        summary: item.summary,
        meta: item.meta ?? {},
        createdAt: item.at,
      })),
    );

    const domainLead = {
      id: String(lead._id),
      leadNo: spec.leadNo,
      name: spec.name,
      email: spec.email,
      phone: spec.phone,
      company: spec.company,
      service: spec.service,
      budget: spec.budget,
      message: spec.message,
      preferredContactTime: spec.preferred,
      duplicateOfLeadId: null,
    } as Lead;
    const team = teamNotification(domainLead, process.env.APP_URL || "http://localhost:3000", null);
    const visitor = visitorConfirmation(domainLead);
    await OutboxModel.insertMany([
      {
        leadId: lead._id,
        kind: "team_notification",
        to: [DEFAULT_NOTIFY_EMAIL],
        subject: team.subject,
        html: team.html,
        text: team.text,
        status: "logged",
        provider: "logged",
        error: null,
        sendKey: `notify:${String(lead._id)}`,
        createdAt,
      },
      {
        leadId: lead._id,
        kind: "visitor_confirmation",
        to: [spec.email],
        subject: visitor.subject,
        html: visitor.html,
        text: visitor.text,
        status: "logged",
        provider: "logged",
        error: null,
        sendKey: `confirm:${String(lead._id)}`,
        createdAt,
      },
    ]);

    if (!spec.sheetFailed) {
      sheetNumber += 1;
      const ownerName = spec.owner === "sara" ? "Sara Khan" : "Hina Merchant";
      await SheetRowModel.create({
        leadId: lead._id,
        leadNo: spec.leadNo,
        rowNumber: sheetNumber,
        values: buildSheetValues({
          receivedAt: createdAt,
          leadNo: spec.leadNo,
          name: spec.name,
          email: spec.email,
          phone: spec.phone,
          company: spec.company,
          service: spec.service,
          budget: spec.budget,
          message: spec.message,
          source: spec.source,
          status: spec.status,
          ownerName,
          nextFollowUpAt: openFollowUp ? dueAt : null,
        }),
      });
    }

    await RunModel.create({
      leadId: lead._id,
      step: spec.sheetFailed ? "sheet" : "saved",
      trigger: "submit",
      result: spec.sheetFailed ? "failed" : "done",
      mode: spec.sheetFailed ? "in_app" : null,
      durationMs: spec.sheetFailed ? 8000 : 12,
      error: spec.sheetFailed ? "The sheet service timed out." : null,
      createdAt,
    });
  }

  await CounterModel.updateOne({ _id: "lead" }, { $set: { seq: 1059 } }, { upsert: true });
  await CounterModel.updateOne({ _id: "sheet" }, { $set: { seq: sheetNumber } }, { upsert: true });
  return { leads: SPECS.length };
}
