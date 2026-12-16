"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  CalendarClock,
  Columns3,
  LayoutDashboard,
  Mail,
  Settings,
  Table2,
  Users,
  Workflow,
} from "lucide-react";
import { signOutAction } from "@/server/actions";
import { roleLabel } from "@/lib/format";
import type { Role } from "@/lib/permissions";

const LINKS = [
  { href: "/app", label: "Dashboard", icon: LayoutDashboard },
  { href: "/app/pipeline", label: "Pipeline", icon: Columns3 },
  { href: "/app/leads", label: "Leads", icon: Users },
  { href: "/app/follow-ups", label: "Follow-ups", icon: CalendarClock },
  { href: "/app/activity", label: "Activity", icon: Activity },
  { href: "/app/sheet", label: "Sheet", icon: Table2 },
  { href: "/app/outbox", label: "Outbox", icon: Mail },
  { href: "/app/automation", label: "Automation", icon: Workflow },
  { href: "/app/settings", label: "Settings", icon: Settings, admin: true },
];

export function WorkspaceNav({
  name,
  role,
}: {
  name: string;
  role: Role;
}) {
  const pathname = usePathname();
  const items = LINKS.filter((item) => !item.admin || role === "admin");
  return (
    <aside className="border-b border-line bg-white md:min-h-screen md:border-b-0 md:border-r">
      <div className="px-4 py-3">
        <Link href="/app" className="text-[15px] font-medium tracking-tight">
          Northline
        </Link>
        <p className="text-[12px] text-muted">Leads</p>
      </div>
      <nav className="flex gap-1 overflow-x-auto px-2 pb-2 md:block md:space-y-0.5 md:px-2 md:pb-4">
        {items.map((item) => {
          const active =
            item.href === "/app" ? pathname === "/app" : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link key={item.href} href={item.href} className="nav-link" data-active={active}>
              <Icon size={15} strokeWidth={1.75} aria-hidden />
              {item.label}
            </Link>
          );
        })}
        <form action={signOutAction} className="md:hidden">
          <button className="nav-link" type="submit">
            Sign out
          </button>
        </form>
      </nav>
      <div className="hidden border-t border-line px-4 py-4 md:block">
        <p className="text-[13px]">{name}</p>
        <p className="text-[12px] text-muted">{roleLabel(role)}</p>
        <form action={signOutAction}>
          <button className="btn btn-secondary mt-3" type="submit">
            Sign out
          </button>
        </form>
      </div>
    </aside>
  );
}
