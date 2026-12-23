"use client";
import { useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { PageHeader } from "@/components/ui";
import { today, trim } from "@/lib/format";
import { useAct, useGet } from "@/lib/query";
import { useCan, useCompany } from "../lib";

const STATUTORY = [
  ["eobiWageBase", "EOBI wage base (monthly)"], ["eobiEmployeeRate", "EOBI employee %"], ["eobiEmployerRate", "EOBI employer %"],
  ["pfEmployeeRate", "Provident fund employee % of basic"], ["pfEmployerRate", "Provident fund employer % of basic"],
  ["unpaidDayDivisor", "Days used to price one unpaid day (0 = days in the month)"],
] as const;
const SLAB = [["fromAmount", "Annual income from"], ["toAmount", "To (blank = no limit)"], ["fixedTax", "Fixed tax"], ["ratePercent", "% above 'from'"]] as const;
type Row = Record<string, string>;
const clean = (row: Row, keys: readonly (readonly [string, string])[]) => Object.fromEntries(keys.map(([k]) => [k, trim(row[k])]));
// The tax year runs July to June and is named after the year it starts.
const currentTaxYear = () => Number(today().slice(0, 4)) - (Number(today().slice(5, 7)) >= 7 ? 0 : 1);

export function Rates() {
  const { api } = useCompany();
  const can = useCan();
  const act = useAct();
  const [version, setVersion] = useState(0);
  const [year, setYear] = useState(currentTaxYear);
  const statutory = useGet<Row>(`${api}/rates/statutory`);
  const slabs = useGet<Row[]>(`${api}/rates/tax-slabs?taxYear=${year}`);
  return (
    <>
      <PageHeader title="Tax & statutory rates" hint="New companies start with Pakistan figures. Check them against current notifications before paying anyone.">
        {can("rates.edit") && can("social_security.edit") && (
          <button className="btn" onClick={async () => {
            if (confirm("Replace tax slabs, EOBI settings and provincial social security with the Pakistan defaults?")) {
              await act(`${api}/rates/pakistan-defaults`, "POST", undefined, "Pakistan rates loaded.");
              setVersion((v) => v + 1);
            }
          }}>Load Pakistan defaults</button>
        )}
      </PageHeader>
      {statutory.data ? <Statutory key={version} data={statutory.data} /> : <p className="muted">{statutory.error?.message ?? "Loading…"}</p>}
      <div className="mt-6 mb-2 flex flex-wrap items-center gap-3">
        <h2 className="font-semibold">Income tax slabs</h2>
        <select className="input !w-52" aria-label="Tax year" value={year} onChange={(e) => setYear(Number(e.target.value))}>
          {[-2, -1, 0, 1].map((d) => { const y = currentTaxYear() + d; return <option key={y} value={y}>July {y} – June {y + 1}</option>; })}
        </select>
      </div>
      {slabs.data ? <Slabs key={`${year}-${version}`} year={year} data={slabs.data} /> : <p className="muted">{slabs.error?.message ?? "Loading…"}</p>}
    </>
  );
}

function Statutory({ data }: { data: Row }) {
  const { api } = useCompany();
  const act = useAct();
  const { register, handleSubmit, formState } = useForm<Row>({ defaultValues: clean({ ...data, unpaidDayDivisor: String(data.unpaidDayDivisor) }, STATUTORY) });
  return (
    <form noValidate onSubmit={handleSubmit((v) => act(`${api}/rates/statutory`, "PUT", v, "Rates saved."))} className="card grid max-w-3xl gap-3 p-5 sm:grid-cols-3">
      {STATUTORY.map(([name, label]) => (
        <label key={name}><span className="label">{label}</span><input className="input" inputMode="decimal" {...register(name)} /></label>
      ))}
      <div className="flex justify-end sm:col-span-3"><button className="btn btn-primary" disabled={formState.isSubmitting}>Save rates</button></div>
    </form>
  );
}

function Slabs({ year, data }: { year: number; data: Row[] }) {
  const { api } = useCompany();
  const act = useAct();
  const { register, control, handleSubmit, formState } = useForm({ defaultValues: { slabs: data.map((s) => clean(s, SLAB)) } });
  const list = useFieldArray({ control, name: "slabs" });
  return (
    <form noValidate onSubmit={handleSubmit((v) => act(`${api}/rates/tax-slabs`, "PUT", { taxYear: year, slabs: v.slabs }, "Tax slabs saved."))} className="card max-w-3xl space-y-2 p-5">
      {!list.fields.length && <p className="muted">No slabs for this year. Income tax is not calculated until you add them.</p>}
      {list.fields.map((row, i) => (
        <div key={row.id} className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[1fr_1fr_1fr_1fr_auto]">
          {SLAB.map(([name, label]) => (
            <label key={name}><span className="label">{label}</span><input className="input" inputMode="decimal" {...register(`slabs.${i}.${name}`)} /></label>
          ))}
          <button type="button" className="btn btn-danger" onClick={() => list.remove(i)}>Remove</button>
        </div>
      ))}
      <div className="flex justify-between pt-2">
        <button type="button" className="btn" onClick={() => list.append({ fromAmount: "", toAmount: "", fixedTax: "0", ratePercent: "" })}>Add slab</button>
        <button className="btn btn-primary" disabled={formState.isSubmitting}>Save slabs</button>
      </div>
    </form>
  );
}
