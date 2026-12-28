import { money, monthName } from "@/lib/format";
import type { Run } from "../lib";

const date = (v: string) => new Date(v).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function calculationStatus(run: Run) {
  if (run.status === "APPROVED") return run.approvedAt ? `Approved on ${new Date(run.approvedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}` : "Approved";
  return run.calculatedAt ? "Calculated" : "Not Calculated";
}

export function PayrollInfoCard({ run }: { run: Run }) {
  const items = [
    ["Period From", date(run.periodFrom)], ["Period To", date(run.periodTo)], ["Tax Year", `${run.taxYear}–${run.taxYear + 1}`],
    ["Number of Employees", run.employees], ["Calculation Status", calculationStatus(run)],
  ];
  return (
    <section className="card mb-4 p-4" aria-label={`${monthName(run.month)} details`}>
      <dl className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {items.map(([label, value]) => (
          <div key={label}><dt className="muted text-xs font-semibold">{label}</dt><dd className="font-semibold">{value}</dd></div>
        ))}
      </dl>
      {run.description && <p className="mt-3 border-t border-[var(--line)] pt-3">{run.description}</p>}
    </section>
  );
}

export function PayrollSummaryCards({ run }: { run: Run }) {
  const calculated = run.status === "APPROVED" || !!run.calculatedAt;
  const some = run.employees > 0;
  // A figure nothing has produced yet shows as a dash, not as zero.
  const cards = [
    { label: "Total Earnings", value: some ? run.earnings : null, color: "var(--good)" },
    { label: "Total Deductions", value: some && (calculated || Number(run.deductions) > 0) ? run.deductions : null, color: "var(--danger)" },
    { label: "Employer Contributions", value: some && calculated ? run.employerCost : null, color: "var(--warn)" },
    { label: "Net Salaries", value: some ? run.net : null, color: "var(--accent)" },
  ];
  return (
    <>
      <div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="card border-t-4 p-3" style={{ borderTopColor: c.color }}>
            <p className="muted text-xs font-semibold">{c.label}</p>
            <p className="text-lg font-semibold tabular-nums" style={{ color: c.color }}>{money(c.value)}</p>
          </div>
        ))}
      </div>
      {!calculated && <p className="card mb-4 p-3">Tax deductions have not been calculated yet; these figures only include the amounts entered so far.</p>}
    </>
  );
}
