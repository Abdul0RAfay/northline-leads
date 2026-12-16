import { connection } from "next/server";

/** Wait for a real request, then read the clock. Keeps the build from baking in a time. */
export async function openRequest(): Promise<Date> {
  await connection();
  return new Date();
}
