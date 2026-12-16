import Link from "next/link";
import { noticeText } from "@/lib/notices";
import type { PipelineStatus } from "@/lib/constants";

const DOT: Record<PipelineStatus, string> = {
  new: "bg-[#3d5a80]",
  contacted: "bg-[#8a5a12]",
  qualified: "bg-[#1f4d3a]",
  won: "bg-[#1f4d3a]",
  lost: "bg-[#8a8a84]",
};

export function StageDot({ status }: { status: PipelineStatus }) {
  return <span className={`inline-block h-1.5 w-1.5 rounded-full ${DOT[status]}`} aria-hidden />;
}

export function PageHeader({
  title,
  children,
}: {
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-[18px] font-medium tracking-tight">{title}</h1>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

export function Notice({ code }: { code?: string }) {
  const text = noticeText(code);
  if (!text) return null;
  return <p className="mb-3 border border-line bg-white px-3 py-2 text-[13px]">{text}</p>;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="px-3 py-8 text-[13px] text-muted">{children}</p>;
}

export function PublicHeader() {
  return (
    <header className="flex items-baseline justify-between border-b border-line pb-4">
      <Link href="/" className="text-[15px] font-medium tracking-tight">
        Northline Interiors
      </Link>
      <Link href="/login" className="text-[13px] text-muted">
        Staff sign in
      </Link>
    </header>
  );
}
