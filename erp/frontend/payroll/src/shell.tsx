"use client";
import clsx from "clsx";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useGet } from "@/lib/query";
import { useCan, useCompany, type Company } from "./lib";
import { ThemeToggle } from "@/components/theme";

// Path, label and the permission that shows it.
const NAV: [string, [string, string, string?][]][] = [
  ["Overview", [["", "Dashboard"]]],
  ["Transactions", [["/payrolls", "Payrolls", "calculation.access"], ["/advances", "Advances", "advances.access"], ["/loans", "Loans", "loans.access"], ["/leaves", "Unpaid leaves & lates", "leaves.access"]]],
  ["People", [["/employees", "Employees", "employees.access"]]],
  ["Masters", [["/components", "Salary components"], ["/accounts", "Chart of accounts", "accounts.access"], ["/departments", "Departments", "departments.access"],
    ["/designations", "Designations", "designations.access"], ["/rates", "Tax & statutory rates", "rates.access"], ["/social-security", "Social security", "social_security.access"]]],
  ["Administration", [["/printing", "Payslip design", "printing.access"], ["/signatures", "E-signatures", "signature.access"], ["/users", "Users", "users.access"],
    ["/roles", "Roles", "roles.access"], ["/business", "Business information", "business.access"], ["/logs", "Audit logs", "logs.access"]]],
];

export function PayrollShell({ children }: { children: ReactNode }) {
  const { companyId, page } = useCompany();
  const path = usePathname();
  const router = useRouter();
  const client = useQueryClient();
  const can = useCan();
  const companies = useGet<Company[]>("/companies");
  const company = companies.data?.find((c) => c.id === companyId);

  const signOut = async () => {
    await api("/auth/logout", "POST").catch(() => null);
    client.clear();
    router.push("/login");
  };

  return (
    <div className="min-h-screen md:flex">
      <aside className="no-print border-b p-3 md:min-h-screen md:w-56 md:shrink-0 md:border-r md:border-b-0" style={{ borderColor: "var(--line)", background: "var(--surface)" }}>
        <Link href="/payroll" className="block px-2 pb-3">
          <span className="muted block text-xs font-semibold">PAYROLL</span>
          <span className="font-semibold">{company?.name ?? "…"}</span>
        </Link>
        <nav className="flex gap-1 overflow-x-auto md:block">
          {NAV.map(([group, items]) => {
            const visible = items.filter(([, , permission]) => !permission || can(permission));
            if (!visible.length) return null;
            return (
              <div key={group} className="contents md:block">
                <p className="muted hidden px-2 pt-3 pb-1 text-[11px] font-semibold uppercase md:block">{group}</p>
                {visible.map(([href, label]) => {
                  const active = href ? path.startsWith(page + href) : path === page;
                  return (
                    <Link key={href} href={page + href} aria-current={active ? "page" : undefined}
                      className={clsx("block rounded-md px-2 py-1.5 whitespace-nowrap", active ? "font-semibold" : "muted")}
                      style={active ? { background: "var(--bg)", color: "var(--accent)" } : undefined}>
                      {label}
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </nav>
        <div className="mt-4 flex items-center justify-between px-2">
          <button className="link" onClick={signOut}>Sign out</button>
          <ThemeToggle />
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 md:p-6">
        {companies.data && !company ? <p className="card p-6">Company not found. <Link className="link" href="/payroll">Choose a company</Link></p> : children}
      </main>
    </div>
  );
}
