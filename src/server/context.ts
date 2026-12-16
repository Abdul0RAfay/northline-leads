import { connectDB } from "@/lib/db";
import { getEmailAdapter, getSheetAdapter } from "@/server/adapters";
import type { Deps } from "@/server/domain";
import {
  mongoActivities,
  mongoFollowUps,
  mongoLeads,
  mongoOutbox,
  mongoRateLimit,
  mongoRuns,
  mongoSettings,
  mongoUsers,
} from "@/server/mongo";

export async function getDeps(): Promise<Deps> {
  await connectDB();
  return {
    leads: mongoLeads,
    followUps: mongoFollowUps,
    activities: mongoActivities,
    outbox: mongoOutbox,
    runs: mongoRuns,
    users: mongoUsers,
    settings: mongoSettings,
    rateLimit: mongoRateLimit,
    sheet: getSheetAdapter(),
    email: getEmailAdapter(),
    now: () => new Date(),
    appUrl: process.env.APP_URL?.replace(/\/$/, "") || "http://localhost:3000",
  };
}
