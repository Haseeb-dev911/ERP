import type { ReactNode } from "react";
import { PayrollShell } from "@payroll/shell";

export default function Layout({ children }: { children: ReactNode }) {
  return <PayrollShell>{children}</PayrollShell>;
}
