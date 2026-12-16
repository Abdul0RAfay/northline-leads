import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { assertCan, type Actor, type Role } from "@/lib/permissions";

export async function requireUser(): Promise<Actor> {
  const session = await auth();
  const role = session?.user?.role;
  if (!session?.user?.id || !role) redirect("/login");
  return {
    id: session.user.id,
    name: session.user.name ?? "Staff",
    email: session.user.email ?? "",
    role: role as Role,
  };
}

export async function requireWriter(): Promise<Actor> {
  const actor = await requireUser();
  assertCan(actor.role, "write");
  return actor;
}

export async function requireAdmin(): Promise<Actor> {
  const actor = await requireUser();
  assertCan(actor.role, "admin");
  return actor;
}
