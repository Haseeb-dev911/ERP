"use client";
import { ArrowRight, Building2, Plus } from "lucide-react";
import { useState } from "react";
import { FormModal } from "@/components/form";
import { PageLink } from "@/components/page-link";
import { ThemeToggle } from "@/components/theme";
import { PageHeader } from "@/components/ui";
import { useGet } from "@/lib/query";
import { AccountMenu } from "@payroll/shell/account-menu";
import type { HrCompany } from "../lib";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function HrCompanies() {
  const companies = useGet<HrCompany[]>("/hr/companies");
  const [adding, setAdding] = useState(false);
  return (
    <main className="enter mx-auto max-w-3xl p-6 pt-12">
      <div className="mb-8 flex justify-end gap-2"><PageLink className="btn" href="/">All modules</PageLink><ThemeToggle /><AccountMenu /></div>
      <PageHeader title="HR companies" hint="Companies you own or were invited to, with your role in each.">
        <button className="btn btn-primary" onClick={() => setAdding(true)}><Plus size={15} />New company</button>
      </PageHeader>
      {companies.isLoading && <div className="skeleton h-24" />}
      {companies.error && <p className="error">{companies.error.message}</p>}
      {companies.data?.length === 0 && <div className="card muted grid place-items-center gap-2 p-10"><Building2 size={28} />Create your first company to start HR.</div>}
      <ul className="grid gap-4 sm:grid-cols-2">
        {companies.data?.map((c) => (
          <li key={c.id}>
            <PageLink href={`/hr/${c.id}`} className="card card-hover flex items-center gap-3 p-5">
              <span className="grid size-11 place-items-center rounded-xl text-lg font-bold" style={{ background: "var(--accent-soft)", color: "var(--accent)" }}>{c.name.charAt(0).toUpperCase()}</span>
              <span className="min-w-0 flex-1"><span className="block truncate font-bold">{c.name} <span className="muted font-semibold">({c.role})</span></span><span className="muted text-xs">Open HR</span></span>
              <ArrowRight size={17} className="muted" />
            </PageLink>
          </li>
        ))}
      </ul>
      {adding && (
        <FormModal title="New HR company" path="/hr/companies" submit="Create company" onClose={() => setAdding(false)}
          defaults={{ leaveStartMonth: "1", timeZone: "Asia/Karachi" }}
          fields={[
            { name: "name", label: "Company name", required: true, minLength: 2, wide: true },
            { name: "leaveStartMonth", label: "Leave year starts in", type: "select", required: true, options: MONTHS.map((m, i) => ({ value: String(i + 1), label: m })) },
            { name: "timeZone", label: "Time zone", type: "select", required: true, options: ["Asia/Karachi", "Europe/London"].map((v) => ({ value: v, label: v })) },
          ]} />
      )}
    </main>
  );
}
