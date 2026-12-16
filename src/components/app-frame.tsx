import { requireUser } from "@/lib/session";
import { openRequest } from "@/lib/request";
import { WorkspaceNav } from "@/components/nav";

export async function AppFrame({ children }: { children: React.ReactNode }) {
  await openRequest();
  const user = await requireUser();
  const secretMissing = !process.env.AUTH_SECRET;
  return (
    <div className="md:grid md:grid-cols-[220px_minmax(0,1fr)]">
      <WorkspaceNav name={user.name} role={user.role} />
      <div className="min-w-0 px-4 py-4 md:px-6 md:py-5">
        {secretMissing ? (
          <p className="mb-3 border border-line bg-white px-3 py-2 text-[13px] text-muted">
            AUTH_SECRET is not set. Sign-in works with a local fallback. Set AUTH_SECRET before
            anyone outside the studio uses this.
          </p>
        ) : null}
        {children}
      </div>
    </div>
  );
}
