import { auth } from "@/auth";
import { openRequest } from "@/lib/request";
import { sheetCsv } from "@/server/queries";

export async function GET() {
  await openRequest();
  const session = await auth();
  if (!session?.user) {
    return new Response("Sign in required.", { status: 401 });
  }
  const csv = await sheetCsv();
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="northline-leads.csv"',
    },
  });
}
