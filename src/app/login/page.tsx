import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "@/components/login-form";
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from "@/lib/constants";

export const metadata: Metadata = { title: "Staff sign in" };

export default function LoginPage() {
  return (
    <main className="mx-auto grid min-h-screen max-w-4xl gap-10 px-5 py-8 md:grid-cols-2 md:items-start md:py-16">
      <div>
        <Link href="/" className="text-[15px] font-medium tracking-tight">
          Northline Interiors
        </Link>
        <h1 className="mt-8 text-[22px] font-medium tracking-tight">Staff sign in</h1>
        <p className="mt-2 text-[14px] text-muted">
          The lead list, follow-ups, and the enquiry sheet.
        </p>
        <LoginForm />
      </div>
      <aside className="panel p-4 text-[13px]">
        <p className="font-medium">Accounts on this installation</p>
        <ul className="mt-3 space-y-2">
          {DEMO_ACCOUNTS.map((account) => (
            <li key={account.email}>
              <span className="num">{account.email}</span>
              <span className="text-muted"> — {account.name}, {account.role}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-muted">
          Password <span className="num text-ink">{DEMO_PASSWORD}</span>
        </p>
      </aside>
    </main>
  );
}
