"use client";
import { ArrowRight, Banknote, Calculator, Users } from "lucide-react";
import { AccountMenu } from "@payroll/shell/account-menu";
import { PageLink } from "./page-link";
import { ThemeToggle } from "./theme";
import { PageHeader } from "./ui";

const MODULES = [
  { name: "HR", href: "/hr", icon: Users, hint: "Employees, leave, attendance, expenses and more." },
  { name: "Payroll", href: "/payroll", icon: Banknote, hint: "Salaries, loans, advances and payslips." },
  { name: "Accounts", href: null, icon: Calculator, hint: "Not available yet." },
];

export function ModuleChooser() {
  return (
    <main className="enter mx-auto max-w-3xl p-6 pt-12">
      <div className="mb-8 flex justify-end gap-2"><ThemeToggle /><AccountMenu /></div>
      <PageHeader title="Choose a module" hint="Each module has its own companies and starts with no data." />
      <ul className="grid gap-4 sm:grid-cols-3">
        {MODULES.map(({ name, href, icon: Icon, hint }) => {
          const body = (
            <>
              <span className="grid size-11 place-items-center rounded-xl" style={{ background: "var(--accent-soft)", color: "var(--accent)" }}><Icon size={20} /></span>
              <span className="flex items-center justify-between font-bold">{name}{href && <ArrowRight size={16} className="muted" />}</span>
              <span className="muted text-xs">{hint}</span>
            </>
          );
          return (
            <li key={name}>
              {href
                ? <PageLink href={href} className="card card-hover flex h-full flex-col gap-3 p-5">{body}</PageLink>
                : <div className="card flex h-full flex-col gap-3 p-5 opacity-60" aria-disabled="true">{body}</div>}
            </li>
          );
        })}
      </ul>
    </main>
  );
}
