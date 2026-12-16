import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { PublicHeader } from "@/components/ui";
import { STUDIO_PHONE } from "@/lib/constants";
import { firstParam } from "@/lib/notices";

export const metadata: Metadata = { title: "Enquiry received" };

export default function ThanksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <main className="mx-auto max-w-xl px-5 py-8">
      <PublicHeader />
      <Suspense fallback={<p className="mt-8 text-[13px] text-muted">Loading…</p>}>
        <ThanksBody searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function ThanksBody({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const ref = firstParam(params.ref);
  return (
    <>
      <h1 className="mt-8 text-[22px] font-medium tracking-tight">We have your enquiry.</h1>
      {ref ? (
        <p className="mt-3 text-[14px]">
          Reference <span className="num font-medium">{ref}</span>
        </p>
      ) : null}
      <p className="mt-3 text-[14px] text-muted">
        Someone from the studio will call or write back within one working day. If you need us
        sooner, call {STUDIO_PHONE}.
      </p>
      <Link href="/" className="btn btn-secondary mt-6">
        Back to the studio
      </Link>
    </>
  );
}
