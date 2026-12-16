import { AppError } from "@/lib/errors";

export type Role = "admin" | "sales" | "viewer";

export type Actor = {
  id: string;
  name: string;
  email: string;
  role: Role;
};

export function canWrite(role: Role): boolean {
  return role === "admin" || role === "sales";
}

export function canAdmin(role: Role): boolean {
  return role === "admin";
}

export function assertCan(role: Role, action: "read" | "write" | "admin"): void {
  if (action === "read") return;
  if (action === "write" && canWrite(role)) return;
  if (action === "admin" && canAdmin(role)) return;
  throw new AppError("You don't have permission to do that.");
}
