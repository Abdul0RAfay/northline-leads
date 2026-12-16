import { Suspense } from "react";
import { AppFrame } from "@/components/app-frame";

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<p className="px-6 py-8 text-[13px] text-muted">Loading the workspace…</p>}>
      <AppFrame>{children}</AppFrame>
    </Suspense>
  );
}
