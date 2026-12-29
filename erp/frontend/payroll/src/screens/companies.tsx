"use client";
import { ArrowRight, Building2, LogOut, Plus } from "lucide-react";
import { PageLink } from "@/components/page-link";
import { useState } from "react";
import { toast } from "sonner";
import { FormModal } from "@/components/form";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import { ThemeToggle, useTheme } from "@/components/theme";
import { PageHeader } from "@/components/ui";
import { authService } from "@/features/auth/services/auth-service";
import { useGet } from "@/lib/query";
import type { Company } from "../lib";

export function Companies() {
  const companies = useGet<Company[]>("/companies");
  const [adding, setAdding] = useState(false);
  const theme = useTheme();
  const [leaving, setLeaving] = useState(false);
  const signOut = async () => {
    setLeaving(true);
    const result = await authService.logout();
    if (!result.success) {
      setLeaving(false);
      return toast.error(result.error);
    }
    // A full page load drops every cached record, so the next person to sign in starts clean.
    window.location.assign("/login");
  };
  return (
    <main className="enter mx-auto max-w-3xl p-6 pt-12">
      <div className="mb-8 flex justify-end gap-2"><PageLink className="btn" href="/">All modules</PageLink><ThemeToggle /><button className="btn" disabled={leaving} onClick={signOut}><LogOut size={14} />Sign out</button></div>
      <PageHeader title="Payroll companies" hint="Each company keeps its own employees, rates and payrolls.">
        <button className="btn btn-primary" onClick={() => setAdding(true)}><Plus size={15} />New company</button>
      </PageHeader>
      {companies.isLoading && <div className="skeleton h-24" />}
      {companies.error && <p className="error">{companies.error.message}</p>}
      {companies.data?.length === 0 && <div className="card muted grid place-items-center gap-2 p-10"><Building2 size={28} />Create your first company to start payroll.</div>}
      <ul className="grid gap-4 sm:grid-cols-2">
        {companies.data?.map((c, i) => (
          <li key={c.id} className="enter" style={{ animationDelay: `${i * 60}ms` }}>
            <PageLink href={`/payroll/${c.id}`} className="group block">
              <SpotlightCard theme={theme} spotlightColor="#7B6CFF" className="card card-hover !rounded-2xl !p-5" style={{ background: "var(--surface)", borderColor: "var(--line)" }}>
                <div className="flex items-center gap-3">
                  <span className="grid size-11 place-items-center rounded-xl text-lg font-bold" style={{ background: "var(--accent-soft)", color: "var(--accent)" }}>{c.name.charAt(0).toUpperCase()}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate font-bold">{c.name}</span><span className="muted text-xs">Open payroll</span></span>
                  <ArrowRight size={17} className="muted transition group-hover:translate-x-1" />
                </div>
              </SpotlightCard>
            </PageLink>
          </li>
        ))}
      </ul>
      {adding && <FormModal title="New company" path="/companies" fields={[{ name: "name", label: "Company name", required: true, minLength: 2, wide: true }]} onClose={() => setAdding(false)} />}
    </main>
  );
}
