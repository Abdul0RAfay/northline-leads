import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { PublicHeader } from "@/components/ui";
import { EnquiryForm } from "@/components/enquiry-form";
import { STUDIO_PHONE } from "@/lib/constants";
import { getPublicServices } from "@/server/queries";

export const metadata: Metadata = { title: "Request a consultation" };

export default function EnquiryPage() {
  return (
    <main className="mx-auto max-w-xl px-5 py-8">
      <PublicHeader />
      <h1 className="mt-8 text-[22px] font-medium tracking-tight">Request a consultation</h1>
      <p className="mt-2 text-[14px] text-muted">
        Tell us the rooms and roughly when you want to start. We reply within one working day, or
        call {STUDIO_PHONE}.
      </p>
      <Suspense fallback={<p className="mt-6 text-[13px] text-muted">Loading the form…</p>}>
        <EnquiryFields />
      </Suspense>
    </main>
  );
}

async function enquiryStamp() {
  await connection();
  return { idempotencyKey: crypto.randomUUID(), submittedAt: Date.now() };
}

async function EnquiryFields() {
  const [services, stamp] = await Promise.all([getPublicServices(), enquiryStamp()]);
  return (
    <EnquiryForm
      services={services}
      idempotencyKey={stamp.idempotencyKey}
      submittedAt={stamp.submittedAt}
    />
  );
}
