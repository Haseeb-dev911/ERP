"use client";
import Link from "next/link";
import { Badge, DataTable, PageHeader } from "@/components/ui";
import { money } from "@/lib/format";
import { useGet } from "@/lib/query";
import { useCan, useCompany } from "../lib";

interface Data {
  employees: { active: number; inactive: number; terminated: number };
  loans: { active: number; outstanding: string } | null;
  advancesThisMonth: string | null;
  users: number;
  recentEmployees: { id: string; code: string; name: string; department: string }[];
  recentLoans: { id: string; reference: string; employee: string; amount: string; outstanding: string; status: string }[];
}

export function Dashboard() {
  const { api, page } = useCompany();
  const can = useCan();
  const q = useGet<Data>(`${api}/dashboard`);
  const d = q.data;
  const tiles = d
    ? [
        ["Active employees", d.employees.active, `${d.employees.inactive} inactive · ${d.employees.terminated} terminated`],
        ["Outstanding loans", money(d.loans?.outstanding), d.loans ? `${d.loans.active} active` : "No access"],
        ["Advances this month", money(d.advancesThisMonth), d.advancesThisMonth === null ? "No access" : ""],
        ["Users", d.users, ""],
      ]
    : [];
  const source = <T,>(data: T[] | undefined) => ({ data, error: q.error, isLoading: q.isLoading });
  return (
    <>
      <PageHeader title="Dashboard">
        {can("calculation.access") && <Link className="btn btn-primary" href={`${page}/payrolls`}>Run payroll</Link>}
        {can("employees.add") && <Link className="btn" href={`${page}/employees/new`}>Add employee</Link>}
      </PageHeader>
      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {tiles.map(([label, value, hint]) => (
          <div key={label} className="card p-4">
            <p className="muted text-xs font-semibold">{label}</p>
            <p className="mt-1 text-2xl font-semibold">{value}</p>
            <p className="muted text-xs">{hint}</p>
          </div>
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <section>
          <h2 className="mb-2 font-semibold">Recent employees</h2>
          <DataTable source={source(d?.recentEmployees)} empty="No employees yet." columns={[
            { head: "ID", cell: (e) => e.code },
            { head: "Name", cell: (e) => <Link className="link" href={`${page}/employees/${e.id}`}>{e.name}</Link> },
            { head: "Department", cell: (e) => e.department },
          ]} />
        </section>
        <section>
          <h2 className="mb-2 font-semibold">Recent loans</h2>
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
