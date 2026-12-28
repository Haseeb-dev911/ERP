"use client";
import { useState } from "react";
import { askConfirm } from "@/components/confirm";
import { Drafted } from "@/components/form";
import { PageHeader, Pending } from "@/components/ui";
import { useAct, useGet } from "@/lib/query";
import { useCompany } from "../lib";
import { clean, currentTaxYear, SLAB, STATUTORY, type Row } from "../rates/fields";
import { SlabsForm, type SlabForm } from "../rates/slabs-form";
import { StatutoryForm } from "../rates/statutory-form";

export function Rates() {
  const { api } = useCompany();
  const act = useAct();
  const [version, setVersion] = useState(0);
  const [year, setYear] = useState(currentTaxYear);
  const statutory = useGet<Row>(`${api}/rates/statutory`, true, { fresh: true });
  const slabs = useGet<Row[]>(`${api}/rates/tax-slabs?taxYear=${year}`, true, { fresh: true });
  return (
    <>
      <PageHeader title="Tax & statutory rates" hint="New companies start with Pakistan figures. Check them against current notifications before paying anyone.">
        {(
          <button className="btn" onClick={() => askConfirm({
            title: "Load Pakistan defaults?",
            message: "Your tax slabs, EOBI settings and provincial social security are replaced. This cannot be undone.",
            label: "Replace rates",
            run: async () => {
              const ok = await act(`${api}/rates/pakistan-defaults`, "POST", undefined, "Pakistan rates loaded.");
              if (ok) setVersion((v) => v + 1);
              return ok;
            },
          })}>Load Pakistan defaults</button>
        )}
      </PageHeader>
      {statutory.data && statutory.isFetchedAfterMount ? (
        <Drafted<Row> key={version} form={`${api}/rates/statutory`} initial={clean({ ...statutory.data, unpaidDayDivisor: String(statutory.data.unpaidDayDivisor) }, STATUTORY) as Row}>
          {(draft, initial) => <StatutoryForm draft={draft} initial={initial} />}
        </Drafted>
      ) : <Pending error={statutory.error} />}
      <div className="mt-6 mb-2 flex flex-wrap items-center gap-3">
        <h2 className="font-semibold">Income tax slabs</h2>
        <select className="input !w-52" aria-label="Tax year" value={year} onChange={(e) => setYear(Number(e.target.value))}>
          {[-2, -1, 0, 1].map((d) => { const y = currentTaxYear() + d; return <option key={y} value={y}>July {y} – June {y + 1}</option>; })}
        </select>
      </div>
      {slabs.data && slabs.isFetchedAfterMount ? (
        <Drafted<SlabForm> key={`${year}-${version}`} form={`${api}/rates/tax-slabs/${year}`} initial={{ slabs: slabs.data.map((row) => clean(row, SLAB) as Row) }}>
          {(draft, initial) => <SlabsForm year={year} draft={draft} initial={initial} />}
        </Drafted>
      ) : <Pending error={slabs.error} />}
    </>
  );
}
