import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-lg px-5 py-16">
      <p className="text-[13px] text-muted">Northline Interiors</p>
      <h1 className="mt-3 text-[22px] font-medium">That page is not here.</h1>
      <p className="mt-2 text-[14px] text-muted">Check the address, or go back to the studio page.</p>
      <Link href="/" className="btn btn-primary mt-5">
        Studio page
      </Link>
    </main>
  );
}
