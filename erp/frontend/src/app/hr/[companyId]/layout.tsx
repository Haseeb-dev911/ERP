import { Suspense, type ReactNode } from "react";
import { HrShell } from "@hr/shell";

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <HrShell>
      <Suspense>{children}</Suspense>
    </HrShell>
  );
}
