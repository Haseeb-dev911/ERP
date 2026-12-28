"use client";
import { Banknote, HandCoins, UserPlus, Users, Wallet } from "lucide-react";
import { PageLink } from "@/components/page-link";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import { useTheme } from "@/components/theme";
import { Badge, DataTable, PageHeader } from "@/components/ui";
import { useAuthStore } from "@/features/auth/store/auth-store";
import { money } from "@/lib/format";
import { useGet } from "@/lib/query";
import { useCompany } from "../lib";

interface Data {
  employees: { active: number; inactive: number; terminated: number };
  loans: { active: number; outstanding: string } | null;
  advancesThisMonth: string | null;
  recentEmployees: { id: string; code: string; name: string; department: string }[];
  recentLoans: { id: string; reference: string; employee: string; amount: string; outstanding: string; status: string }[];
}

export function Dashboard() {
  const { api, page } = useCompany();
  const theme = useTheme();
  const user = useAuthStore((s) => s.user);
  const q = useGet<Data>(`${api}/dashboard`);
  const d = q.data;
  const source = <T,>(data: T[] | undefined) => ({ data, error: q.error, isLoading: q.isLoading });
  // Money is printed from the server's decimal string, never turned into a float.
  const tiles = d
    ? [
        { label: "Active employees", icon: Users, href: "/employees", value: d.employees.active, hint: `${d.employees.inactive} inactive · ${d.employees.terminated} terminated` },
        { label: "Outstanding loans", icon: Wallet, href: "/loans", value: money(d.loans?.outstanding), hint: d.loans ? `${d.loans.active} active` : "No access" },
        { label: "Advances this month", icon: HandCoins, href: "/advances", value: money(d.advancesThisMonth), hint: d.advancesThisMonth === null ? "No access" : "" },
      ]
    : [];
  const total = d ? d.employees.active + d.employees.inactive + d.employees.terminated : 0;
  const workforce = d
    ? ([["Active", d.employees.active, "var(--accent)"], ["Inactive", d.employees.inactive, "var(--warn)"], ["Terminated", d.employees.terminated, "var(--muted)"]] as const)
    : [];

  return (
    <>
      <PageHeader title={user ? `Hello, ${user.name.split(" ")[0]}` : "Dashboard"} hint="Here is where your payroll stands.">
        {<PageLink className="btn" href={`${page}/employees/new`}><UserPlus size={15} />Add employee</PageLink>}
        {<PageLink className="btn btn-primary" href={`${page}/payrolls`}><Banknote size={15} />Run payroll</PageLink>}
      </PageHeader>
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {!d && !q.error && [0, 1, 2].map((i) => <div key={i} className="skeleton h-32" />)}
        {tiles.map(({ label, icon: Icon, href, value, hint }, i) => (
          <PageLink key={label} href={page + href} className="enter block" style={{ animationDelay: `${i * 60}ms` }}>
            <SpotlightCard theme={theme} spotlightColor="#7B6CFF" className="card card-hover h-full !rounded-2xl !p-5" style={{ background: "var(--surface)", borderColor: "var(--line)" }}>
              <span className="mb-3 grid size-9 place-items-center rounded-xl" style={{ background: "var(--accent-soft)", color: "var(--accent)" }}><Icon size={17} /></span>
              <p className="muted text-xs font-semibold">{label}</p>
              <p className="mt-0.5 text-2xl font-extrabold tracking-tight tabular-nums">{value}</p>
              <p className="muted text-xs">{hint || " "}</p>
            </SpotlightCard>
          </PageLink>
        ))}
      </div>

      {total > 0 && (
        <section className="card enter mb-6 p-5">
          <h2 className="mb-3 font-bold">Workforce</h2>
          <div className="flex h-3 gap-0.5 overflow-hidden rounded-full">
            {workforce.filter(([, count]) => count).map(([name, count, color]) => (
              <span key={name} title={`${name}: ${count}`} className="transition hover:brightness-125" style={{ flexGrow: count, background: color }} />
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-5">
            {workforce.map(([name, count, color]) => (
              <span key={name} className="muted flex items-center gap-2 text-xs"><span className="size-2.5 rounded-full" style={{ background: color }} />{name} <strong className="text-(--ink)">{count}</strong></span>
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <section>
          <h2 className="mb-2 font-bold">Recent employees</h2>
          <DataTable source={source(d?.recentEmployees)} empty="No employees yet." columns={[
            { head: "ID", cell: (e) => e.code },
            { head: "Name", cell: (e) => <PageLink className="link" href={`${page}/employees/${e.id}`}>{e.name}</PageLink> },
            { head: "Department", cell: (e) => e.department },
          ]} />
        </section>
        <section>
          <h2 className="mb-2 font-bold">Recent loans</h2>
          <DataTable source={source(d?.recentLoans)} empty="No loans yet." columns={[
            { head: "Reference", cell: (l) => l.reference },
            { head: "Employee", cell: (l) => l.employee },
            { head: "Outstanding", num: true, cell: (l) => money(l.outstanding) },
            { head: "Status", cell: (l) => <Badge value={l.status} /> },
          ]} />
        </section>
      </div>
    </>
  );
}
