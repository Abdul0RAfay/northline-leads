import mongoose from "mongoose";
import { connectDB } from "../src/lib/db";
import { seedDemo } from "../src/server/seed";

async function main() {
  await connectDB();
  const result = await seedDemo();
  console.log(`Seeded ${result.leads} leads in database "${process.env.MONGODB_DB || "northline"}".`);
  await mongoose.disconnect();
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
