"use client";

export default function WorkspaceError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="max-w-lg">
      <h1 className="text-[18px] font-medium">This page didn&apos;t load.</h1>
      <p className="mt-2 text-[14px] text-muted">
        The workspace could not read its data. Check that MONGODB_URI points at the northline
        database, then try again.
      </p>
      <button className="btn btn-primary mt-4" type="button" onClick={reset}>
        Try again
      </button>
    </div>
  );
}
