"use client";
import clsx from "clsx";
import { Menu, Search } from "lucide-react";
import { PageLink, Progress } from "@/components/page-link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { useIsFetching } from "@tanstack/react-query";
import { ThemeToggle } from "@/components/theme";
import { useGet } from "@/lib/query";
import { useCompany, type Company } from "./lib";
import { AccountMenu } from "./shell/account-menu";
import { JumpTo } from "./shell/jump-to";
import { NAV } from "./shell/nav";

/** Its own component, so a request starting or ending does not redraw the whole shell. */
const Fetching = () => (useIsFetching() > 0 ? <Progress /> : null);

export function PayrollShell({ children }: { children: ReactNode }) {
  const { companyId, page } = useCompany();
  const path = usePathname();
  const companies = useGet<Company[]>("/companies");
  const company = companies.data?.find((c) => c.id === companyId);
  const [open, setOpen] = useState(false);
  const [finding, setFinding] = useState(false);
  const router = useRouter();
  const [jumping, startJump] = useTransition();

  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setFinding(true);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  return (
    <div className="min-h-screen md:flex">
      <Fetching />
      {open && <button className="fixed inset-0 z-10 bg-black/40 md:hidden" aria-label="Close menu" onClick={() => setOpen(false)} />}
      <aside className={clsx("no-print fixed inset-y-0 left-0 z-10 flex w-64 flex-col border-r p-3 transition-transform md:sticky md:top-0 md:h-screen md:shrink-0 md:translate-x-0", !open && "-translate-x-full")}
        style={{ borderColor: "var(--line)", background: "var(--surface)" }}>
        <PageLink href="/payroll" className="card-hover mb-2 flex items-center gap-3 rounded-xl border p-2.5" style={{ borderColor: "var(--line)" }}>
          <span className="grid size-9 place-items-center rounded-lg font-bold" style={{ background: "var(--accent)", color: "var(--accent-ink)" }}>
            {company?.name.charAt(0).toUpperCase() ?? "…"}
          </span>
          <span className="min-w-0">
            <span className="block truncate font-bold">{company?.name ?? "…"}</span>
            <span className="muted block text-[11px]">Payroll · switch company</span>
          </span>
        </PageLink>
        <nav className="min-h-0 flex-1 overflow-y-auto">
          {NAV.map(([group, items]) => (
            <div key={group}>
              <p className="muted px-3 pt-4 pb-1 text-[10px] font-bold tracking-widest uppercase">{group}</p>
              {items.map(([href, label, Icon]) => {
                const active = href ? path.startsWith(page + href) : path === page;
                return (
                  <PageLink key={href} href={page + href} aria-current={active ? "page" : undefined}
                    className={clsx("relative flex items-center gap-2.5 rounded-lg px-3 py-2 transition hover:translate-x-0.5", active ? "font-bold" : "muted hover:text-(--ink)")}
                    style={active ? { color: "var(--accent)" } : undefined}>
                    {active && <span className="absolute inset-0 rounded-lg" style={{ background: "var(--accent-soft)" }} />}
                    <Icon size={16} className="relative shrink-0" /><span className="relative truncate">{label}</span>
                  </PageLink>
                );
              })}
            </div>
          ))}
        </nav>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="no-print sticky top-0 z-[5] flex items-center gap-2 border-b px-4 py-3 backdrop-blur md:px-8"
          style={{ borderColor: "var(--line)", background: "color-mix(in srgb, var(--bg) 82%, transparent)" }}>
          <button className="btn !px-2.5 md:hidden" onClick={() => setOpen(true)} aria-label="Open menu"><Menu size={15} /></button>
          <button className="btn muted w-72 max-w-full !justify-start !font-medium" onClick={() => setFinding(true)}>
            <Search size={14} />Jump to…<kbd className="ml-auto font-mono text-[11px]">Ctrl K</kbd>
          </button>
          <span className="flex-1" />
          <ThemeToggle />
          <AccountMenu />
        </header>
        <main key={path} className="enter mx-auto max-w-[1400px] p-4 md:p-8">
          {companies.data && !company ? <p className="card p-6">Company not found. <PageLink className="link" href="/payroll">Choose a company</PageLink></p> : children}
        </main>
      </div>

      {jumping && <Progress />}
      {finding && <JumpTo onPick={(href) => startJump(() => router.push(page + href))} onClose={() => setFinding(false)} />}
    </div>
  );
}
