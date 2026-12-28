"use client";
import clsx from "clsx";
import {
  BadgeCheck, Banknote, BookOpen, Briefcase, Building2, CalendarOff, HandCoins, KeyRound, LayoutDashboard, LogOut, Menu, PenLine,
  Percent, Receipt, ScrollText, Search, ShieldPlus, SlidersHorizontal, Users, Wallet, X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useIsFetching } from "@tanstack/react-query";
import { toast } from "sonner";
import { FormModal } from "@/components/form";
import { ThemeToggle } from "@/components/theme";
import { Modal } from "@/components/ui";
import { authService } from "@/features/auth/services/auth-service";
import { useAuthStore } from "@/features/auth/store/auth-store";
import { useGet } from "@/lib/query";
import { useCompany, type Company } from "./lib";

type Item = [path: string, label: string, icon: typeof Users];
// Path, label and icon.
const NAV: [string, Item[]][] = [
  ["Overview", [["", "Dashboard", LayoutDashboard]]],
  ["Transactions", [["/payrolls", "Payrolls", Banknote], ["/advances", "Advances", HandCoins],
    ["/loans", "Loans", Wallet], ["/leaves", "Unpaid leaves & lates", CalendarOff]]],
  ["People", [["/employees", "Employees", Users]]],
  ["Masters", [["/components", "Salary components", SlidersHorizontal], ["/accounts", "Chart of accounts", BookOpen],
    ["/departments", "Departments", Building2], ["/designations", "Designations", Briefcase],
    ["/rates", "Tax & statutory rates", Percent], ["/social-security", "Social security", ShieldPlus]]],
  ["Administration", [["/printing", "Payslip design", Receipt], ["/signatures", "E-signatures", PenLine],
    ["/business", "Business information", BadgeCheck], ["/logs", "Audit logs", ScrollText]]],
];

export function PayrollShell({ children }: { children: ReactNode }) {
  const { companyId, page } = useCompany();
  const path = usePathname();
  const router = useRouter();
  const { user } = useAuthStore();
  const companies = useGet<Company[]>("/companies");
  const company = companies.data?.find((c) => c.id === companyId);
  const [open, setOpen] = useState(false);
  const [finding, setFinding] = useState(false);
  const [account, setAccount] = useState(false);
  const [password, setPassword] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const fetching = useIsFetching();

  // Closes the account menu. A full-screen catcher would be boxed in by the header's blur.
  useEffect(() => {
    if (!account) return;
    const away = (e: MouseEvent | KeyboardEvent) =>
      (e instanceof KeyboardEvent ? e.key === "Escape" : !menu.current?.contains(e.target as Node)) && setAccount(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", away);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", away);
    };
  }, [account]);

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

  const signOut = async (everywhere = false) => {
    const result = await (everywhere ? authService.logoutAll() : authService.logout());
    if (!result.success) return toast.error(result.error);
    // A full page load drops every cached record, so the next person to sign in starts clean.
    window.location.assign("/login");
  };

  return (
    <div className="min-h-screen md:flex">
      {fetching > 0 && <div className="progress no-print" role="progressbar" aria-label="Loading" />}
      {open && <button className="fixed inset-0 z-10 bg-black/40 md:hidden" aria-label="Close menu" onClick={() => setOpen(false)} />}
      <aside className={clsx("no-print fixed inset-y-0 left-0 z-10 flex w-64 flex-col border-r p-3 transition-transform md:sticky md:top-0 md:h-screen md:shrink-0 md:translate-x-0", !open && "-translate-x-full")}
        style={{ borderColor: "var(--line)", background: "var(--surface)" }}>
        <Link href="/payroll" className="card-hover mb-2 flex items-center gap-3 rounded-xl border p-2.5" style={{ borderColor: "var(--line)" }}>
          <span className="grid size-9 place-items-center rounded-lg font-bold" style={{ background: "var(--accent)", color: "var(--accent-ink)" }}>
            {company?.name.charAt(0).toUpperCase() ?? "…"}
          </span>
          <span className="min-w-0">
            <span className="block truncate font-bold">{company?.name ?? "…"}</span>
            <span className="muted block text-[11px]">Payroll · switch company</span>
          </span>
        </Link>
        <nav className="min-h-0 flex-1 overflow-y-auto">
          {NAV.map(([group, items]) => (
            <div key={group}>
              <p className="muted px-3 pt-4 pb-1 text-[10px] font-bold tracking-widest uppercase">{group}</p>
              {items.map(([href, label, Icon]) => {
                const active = href ? path.startsWith(page + href) : path === page;
                return (
                  <Link key={href} href={page + href} aria-current={active ? "page" : undefined}
                    className={clsx("relative flex items-center gap-2.5 rounded-lg px-3 py-2 transition hover:translate-x-0.5", active ? "font-bold" : "muted hover:text-(--ink)")}
                    style={active ? { color: "var(--accent)" } : undefined}>
                    {active && <span className="absolute inset-0 rounded-lg" style={{ background: "var(--accent-soft)" }} />}
                    <Icon size={16} className="relative shrink-0" /><span className="relative truncate">{label}</span>
                  </Link>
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
          <div className="relative" ref={menu}>
            <button className="btn !px-2" onClick={() => setAccount(!account)} aria-expanded={account} aria-label="Account menu">
              <span className="grid size-6 place-items-center rounded-full text-[11px]" style={{ background: "var(--accent-soft)", color: "var(--accent)" }}>
                {user?.name.charAt(0).toUpperCase()}
              </span>
              <span className="hidden max-w-32 truncate sm:inline">{user?.name}</span>
            </button>
            {account && (
              <>
                <div className="card pop absolute right-0 mt-2 w-60 p-2" onClick={() => setAccount(false)}>
                  <p className="muted truncate px-2 py-1 text-xs">{user?.email}</p>
                  <button className="btn w-full !justify-start !border-0" onClick={() => setPassword(true)}><KeyRound size={14} />Change password</button>
                  <button className="btn w-full !justify-start !border-0" onClick={() => signOut()}><LogOut size={14} />Sign out</button>
                  <button className="btn btn-danger w-full !justify-start !border-0" onClick={() => signOut(true)}><LogOut size={14} />Sign out on all devices</button>
                </div>
              </>
            )}
          </div>
        </header>
        <main key={path} className="enter mx-auto max-w-[1400px] p-4 md:p-8">
          {companies.data && !company ? <p className="card p-6">Company not found. <Link className="link" href="/payroll">Choose a company</Link></p> : children}
        </main>
      </div>

      {finding && <JumpTo items={NAV.flatMap(([, items]) => items)} page={page} onClose={() => setFinding(false)} />}
      {password && (
        <FormModal title="Change password" path="/auth/change-password" onClose={() => setPassword(false)} fields={[
          { name: "currentPassword", label: "Current password", type: "password", required: true, wide: true },
          { name: "newPassword", label: "New password (at least 6 characters)", type: "password", required: true, minLength: 6, wide: true },
        ]} />
      )}
    </div>
  );
}

function JumpTo({ items, page, onClose }: { items: Item[]; page: string; onClose: () => void }) {
  const router = useRouter();
  const [term, setTerm] = useState("");
  const [index, setIndex] = useState(0);
  const found = items.filter(([, label]) => label.toLowerCase().includes(term.trim().toLowerCase()));
  const go = (href: string) => {
    onClose();
    router.push(page + href);
  };
  return (
    <Modal title="Jump to" onClose={onClose}>
      <input autoFocus className="input" placeholder="Type a page name" aria-label="Page name" value={term}
        onChange={(e) => { setTerm(e.target.value); setIndex(0); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") setIndex(Math.min(index + 1, found.length - 1));
          if (e.key === "ArrowUp") setIndex(Math.max(index - 1, 0));
          if (e.key === "Enter" && found[index]) go(found[index][0]);
        }} />
      <ul className="mt-3 max-h-80 overflow-y-auto">
        {found.map(([href, label, Icon], i) => (
          <li key={href}>
            <button className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left" onMouseEnter={() => setIndex(i)} onClick={() => go(href)}
              style={i === index ? { background: "var(--accent-soft)", color: "var(--accent)" } : undefined}>
              <Icon size={16} />{label}
            </button>
          </li>
        ))}
        {!found.length && <li className="muted p-3 text-center"><X size={14} className="mr-1 inline" />No page matches.</li>}
      </ul>
    </Modal>
  );
}
