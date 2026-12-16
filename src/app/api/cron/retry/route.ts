import { retryOutstanding } from "@/server/engine";
import { getDeps } from "@/server/context";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return Response.json({ error: "CRON_SECRET is not set." }, { status: 401 });
  }
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }
  if (!process.env.MONGODB_URI) {
    return Response.json({ error: "MONGODB_URI is not set." }, { status: 503 });
  }
  const deps = await getDeps();
  const result = await retryOutstanding(deps, null, "cron");
  return Response.json({ retried: result.count });
}
