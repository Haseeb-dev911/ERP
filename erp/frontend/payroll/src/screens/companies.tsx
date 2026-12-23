"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { FormModal } from "@/components/form";
import { PageHeader } from "@/components/ui";
import { api } from "@/lib/api";
import { useGet } from "@/lib/query";
import type { Company } from "../lib";

export function Companies() {
  const companies = useGet<Company[]>("/companies");
  const [adding, setAdding] = useState(false);
  const router = useRouter();
  const client = useQueryClient();
  return (
    <main className="mx-auto max-w-2xl p-6">
      <PageHeader title="Payroll companies" hint="Each company keeps its own employees, rates and payrolls.">
        <button className="btn" onClick={async () => { await api("/auth/logout", "POST").catch(() => null); client.clear(); router.push("/login"); }}>Sign out</button>
        <button className="btn btn-primary" onClick={() => setAdding(true)}>New company</button>
      </PageHeader>
      {companies.isLoading && <p className="muted">Loading…</p>}
      {companies.error && <p className="error">{companies.error.message}</p>}
      {companies.data?.length === 0 && <p className="card muted p-6 text-center">Create your first company to start payroll.</p>}
      <ul className="space-y-2">
        {companies.data?.map((c) => (
          <li key={c.id}><Link href={`/payroll/${c.id}`} className="card block p-4 font-semibold">{c.name}</Link></li>
        ))}
      </ul>
      {adding && <FormModal title="New company" path="/companies" fields={[{ name: "name", label: "Company name", required: true, wide: true }]} onClose={() => setAdding(false)} />}
    </main>
  );
}
