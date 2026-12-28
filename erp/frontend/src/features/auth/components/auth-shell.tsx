"use client";
import { Calculator, FileText, ShieldCheck } from "lucide-react";
import dynamic from "next/dynamic";
import { useSyncExternalStore, type ReactNode } from "react";
import { ThemeToggle, useTheme } from "@/components/theme";
import { Brand } from "./auth-ui-primitives";

const POINTS = [
  [Calculator, "Pakistan payroll rules", "Income tax slabs, EOBI and social security, calculated for you."],
  [FileText, "Payslips you design", "PDF payslips with your logo and e-signatures."],
  [ShieldCheck, "Your data stays yours", "Every company is kept separate, with a full audit trail."],
] as const;

const Aurora = dynamic(() => import("@/components/reactbits/Aurora"), { ssr: false });
const BlurText = dynamic(() => import("@/components/reactbits/BlurText"), {
  ssr: false,
  loading: () => <p className="h-12" />,
});

const WIDE = "(min-width: 1024px)";
const useWide = () =>
  useSyncExternalStore(
    (changed) => {
      const media = matchMedia(WIDE);
      media.addEventListener("change", changed);
      return () => media.removeEventListener("change", changed);
    },
    () => matchMedia(WIDE).matches,
    () => false,
  );

export function AuthShell({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  const theme = useTheme();
  const wide = useWide();
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden border-r p-10 lg:flex" style={{ borderColor: "var(--line)", background: "var(--surface)" }}>
        {wide && <Aurora className="!absolute inset-0" opacity={theme === "light" ? 0.45 : 0.7} colorStops={["#5B4BE8", "#22C7E8", "#B15BE8"]} speed={0.6} />}
        <div className="relative"><Brand /></div>
        <div className="relative max-w-md space-y-6">
          {wide && <BlurText text="Run payroll with confidence." className="text-4xl leading-tight font-extrabold tracking-tight" delay={90} />}
          <ul className="space-y-3">
            {POINTS.map(([Icon, name, text], i) => (
              <li key={name} className="card card-hover enter flex gap-3 p-4 backdrop-blur" style={{ animationDelay: `${i * 90}ms`, background: "color-mix(in srgb, var(--surface) 82%, transparent)" }}>
                <Icon size={20} style={{ color: "var(--accent)" }} />
                <span><span className="block font-semibold">{name}</span><span className="muted text-[13px]">{text}</span></span>
              </li>
            ))}
          </ul>
        </div>
        <p className="muted relative text-xs">Your records stay scoped to your company.</p>
      </aside>
      <div className="flex min-h-screen flex-col">
        <header className="flex items-center justify-between p-5">
          <div className="lg:invisible"><Brand /></div>
          <ThemeToggle />
        </header>
        <main className="flex flex-1 items-center justify-center px-4 pb-16">
          <div className="pop w-full max-w-[420px] space-y-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
              {hint && <p className="muted mt-1">{hint}</p>}
            </div>
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
