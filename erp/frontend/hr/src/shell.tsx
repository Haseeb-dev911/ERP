"use client";
import clsx from "clsx";
import {
  BadgeCheck, Banknote, BarChart3, BookOpen, CalendarDays, CalendarOff, Clock, FileText, HandCoins, Hourglass, LayoutDashboard, Menu,
  Receipt, ReceiptText, Settings, ShieldPlus, SlidersHorizontal, Timer, Trophy, Users, Wallet, Plane, Calculator,
} from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useIsFetching } from "@tanstack/react-query";
import { PageLink, Progress } from "@/components/page-link";
import { ThemeToggle } from "@/components/theme";
import { useGet } from "@/lib/query";
import { AccountMenu } from "@payroll/shell/account-menu";
import { useHr, useMeta, type HrCompany } from "./lib";
import { NotificationBell } from "./notifications";

type Item = [path: string, label: string, icon: typeof Users, permission?: string];

const NAV: [string, Item[]][] = [
  ["", [
    ["", "Dashboard", LayoutDashboard],
    ["/employees", "Employees", Users, "employees.view"],
    ["/leaves", "Leaves", Plane, "leaves.view"],
    ["/attendance", "Attendance", Clock, "attendance.view"],
    ["/toil", "TOIL", Hourglass, "time.view"],
    ["/overtime", "Overtime", Timer, "time.view"],
    ["/claims", "Expense Claim", ReceiptText, "expenses.view"],
    ["/expenses", "Expense Detail", Receipt, "expenses.view"],
    ["/calendar", "Calendar", CalendarDays, "calendar.view"],
    ["/kudos", "Kudos", Trophy, "kudos.view"],
    ["/documents", "Company Documents", FileText, "documents.view"],
  ]],
  ["Payroll", [
    ["/payroll/payrolls", "Payroll Processing", Banknote],
    ["/payroll/advances", "Advances", HandCoins],
    ["/payroll/loans", "Loans", Wallet],
    ["/payroll/leaves", "Unpaid Leave", CalendarOff],
    ["/payroll/employees", "Employee Tax Settings", Calculator],
    ["/payroll/components", "Payroll Components", SlidersHorizontal],
    ["/payroll/social-security", "Social Security", ShieldPlus],
    ["/payroll/accounts", "Chart of Accounts", BookOpen],
    ["/payroll/printing", "Payroll Printing", BadgeCheck],
  ]],
  ["", [
    ["/reports", "Reports", BarChart3, "reports.view"],
    ["/settings", "Settings", Settings, "settings.view"],
  ]],
];

/** Its own component, so a request starting or ending does not redraw the whole shell. */
const Fetching = () => (useIsFetching() > 0 ? <Progress /> : null);

export function HrShell({ children }: { children: ReactNode }) {
  const { companyId, page } = useHr();
  const path = usePathname();
  const companies = useGet<HrCompany[]>("/hr/companies");
  const company = companies.data?.find((c) => c.id === companyId);
  // Asked only of HR staff: the server refuses anyone else.
  const meta = useMeta(!!company?.dashboards.includes("HR"));
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  // Only the HR dashboard has screens so far.
  const waiting = company && !company.dashboards.includes("HR");

  const allowed = (group: string, [, , , permission]: Item) =>
    group === "Payroll" ? !!meta.data?.owner : !permission || !!meta.data?.permissions.includes(permission);

  return (
    <div className="min-h-screen md:flex">
      <Fetching />
      {open && <button className="fixed inset-0 z-10 bg-black/40 md:hidden" aria-label="Close menu" onClick={() => setOpen(false)} />}
      <aside className={clsx("no-print fixed inset-y-0 left-0 z-10 flex w-64 flex-col border-r p-3 transition-transform md:sticky md:top-0 md:h-screen md:shrink-0 md:translate-x-0", !open && "-translate-x-full")}
        style={{ borderColor: "var(--line)", background: "var(--surface)" }}>
        <PageLink href="/hr" className="card-hover mb-2 flex items-center gap-3 rounded-xl border p-2.5" style={{ borderColor: "var(--line)" }}>
          <span className="grid size-9 place-items-center rounded-lg font-bold" style={{ background: "var(--accent)", color: "var(--accent-ink)" }}>
            {company?.name.charAt(0).toUpperCase() ?? "…"}
          </span>
          <span className="min-w-0">
            <span className="block truncate font-bold">{company?.name ?? "…"}</span>
            <span className="muted block text-[11px]">HR · switch company</span>
          </span>
        </PageLink>
        <nav className="min-h-0 flex-1 overflow-y-auto">
          {!waiting && NAV.map(([group, items], g) => {
            const visible = items.filter((item) => allowed(group, item));
            if (!visible.length) return null;
            return (
              <div key={g}>
                {group && <p className="muted px-3 pt-4 pb-1 text-[10px] font-bold tracking-widest uppercase">{group}</p>}
                {visible.map(([href, label, Icon]) => {
                  const active = href ? path.startsWith(page + href) : path === page;
                  return (
                    <PageLink key={href} href={page + href} aria-current={active ? "page" : undefined}
                      className={clsx("flex items-center gap-2.5 rounded-lg px-3 py-2 transition", active ? "font-bold" : "muted hover:text-(--ink)")}
                      style={active ? { color: "var(--accent-ink)", background: "var(--accent)" } : undefined}>
                      <Icon size={16} className="shrink-0" /><span className="truncate">{label}</span>
                    </PageLink>
                  );
                })}
              </div>
            );
          })}
        </nav>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="no-print sticky top-0 z-5 flex items-center gap-2 border-b px-4 py-3 backdrop-blur md:px-8"
          style={{ borderColor: "var(--line)", background: "color-mix(in srgb, var(--bg) 82%, transparent)" }}>
          <button className="btn px-2.5! md:hidden" onClick={() => setOpen(true)} aria-label="Open menu"><Menu size={15} /></button>
          <PageLink href="/" className="btn muted">All modules</PageLink>
          <span className="flex-1" />
          {company && <NotificationBell />}
          <ThemeToggle />
          <AccountMenu />
        </header>
        <main key={path} className="enter mx-auto max-w-350 p-4 md:p-8">
          {companies.data && !company ? <p className="card p-6">Company not found. <PageLink className="link" href="/hr">Choose a company</PageLink></p>
            : waiting ? (
              <div className="card space-y-2 p-6">
                <h1 className="text-xl font-bold">{company.role} access to {company.name}</h1>
                <p>Your access is active. The {company.dashboards.map((d) => (d === "MANAGER" ? "Manager" : "Employee")).join(" and ")} screens are not built yet, so there is nothing to open here for now.</p>
                <PageLink className="btn" href="/hr">Back to companies</PageLink>
              </div>
            )
            : meta.error ? <p className="card p-6 error" role="alert">{meta.error.message}</p> : children}
        </main>
      </div>
    </div>
  );
}
