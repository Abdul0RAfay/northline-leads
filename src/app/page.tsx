import type { Metadata } from "next";
import Link from "next/link";
import { PublicHeader } from "@/components/ui";
import { STUDIO_PHONE } from "@/lib/constants";

export const metadata: Metadata = { title: "Northline Interiors" };

export default function HomePage() {
  return (
    <main className="mx-auto max-w-3xl px-5 py-8 md:py-12">
      <PublicHeader />
      <div className="mt-10 grid gap-10 md:grid-cols-[1.4fr_1fr] md:gap-16">
        <div>
          <h1 className="max-w-md text-[28px] font-medium leading-tight tracking-tight">
            Joinery and interiors for houses and small offices in Karachi.
          </h1>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-muted">
            Northline draws and specifies kitchens, wardrobes, and fit-outs. The studio is six
            people. We visit sites inside the city, then the workshop builds what was drawn.
          </p>
          <Link href="/enquiry" className="btn btn-primary mt-6">
            Request a consultation
          </Link>
        </div>
        <dl className="space-y-4 text-[14px]">
          <div>
            <dt className="text-[13px] text-muted">Studio</dt>
            <dd>Office 4, 12th Commercial Street, DHA Phase 6</dd>
          </div>
          <div>
            <dt className="text-[13px] text-muted">Hours</dt>
            <dd>Tuesday to Saturday, 11:00–18:00</dd>
          </div>
          <div>
            <dt className="text-[13px] text-muted">Phone</dt>
            <dd className="num">{STUDIO_PHONE}</dd>
          </div>
          <div>
            <dt className="text-[13px] text-muted">Work we take on</dt>
            <dd>Full homes, kitchens and wardrobes, office fit-outs, single rooms.</dd>
          </div>
        </dl>
      </div>
    </main>
  );
}
