"use client";
import { useForm, useFieldArray, useWatch } from "react-hook-form";
import { PageHeader } from "@/components/ui";
import { trim } from "@/lib/format";
import { useAct, useGet } from "@/lib/query";
import { useCompany } from "../lib";

interface Scheme {
  province: string; active: boolean; type: "FLAT_RATE" | "FIXED"; employeeRate: string; employerRate: string;
  wageCeiling: string; employeeAmount: string; employerAmount: string;
}
const FLAT = [["employeeRate", "Employee %"], ["employerRate", "Employer %"], ["wageCeiling", "Wage ceiling"]] as const;
const FIXED = [["employeeAmount", "Employee amount"], ["employerAmount", "Employer amount"]] as const;

export function SocialSecurity() {
  const { api } = useCompany();
  const q = useGet<Scheme[]>(`${api}/rates/social-security`);
  return (
    <>
      <PageHeader title="Social security" hint="Set up the provinces your employees belong to." />
      {q.data ? <Schemes data={q.data} /> : <p className="muted">{q.error?.message ?? "Loading…"}</p>}
    </>
  );
}

function Schemes({ data }: { data: Scheme[] }) {
  const { api } = useCompany();
  const act = useAct();
  const { register, control, handleSubmit, formState } = useForm({
    defaultValues: {
      schemes: data.map((s) => ({
        province: s.province, active: s.active, type: s.type, employeeRate: trim(s.employeeRate), employerRate: trim(s.employerRate),
        wageCeiling: trim(s.wageCeiling), employeeAmount: trim(s.employeeAmount), employerAmount: trim(s.employerAmount),
      })),
    },
  });
  const list = useFieldArray({ control, name: "schemes" });
  const values = useWatch({ control, name: "schemes" });
  return (
    <form noValidate onSubmit={handleSubmit((v) => act(`${api}/rates/social-security`, "PUT", v, "Social security saved."))} className="max-w-4xl space-y-2">
      {list.fields.map((row, i) => (
        <fieldset key={row.id} className="card flex flex-wrap items-end gap-3 p-4">
          <label className="flex w-full items-center gap-2 font-semibold"><input type="checkbox" {...register(`schemes.${i}.active`)} />{row.province}</label>
          {values[i]?.active && (
            <>
              <label><span className="label">Type</span>
                <select className="input" {...register(`schemes.${i}.type`)}><option value="FLAT_RATE">Percentage</option><option value="FIXED">Fixed amount</option></select>
              </label>
              {(values[i]?.type === "FIXED" ? FIXED : FLAT).map(([name, label]) => (
                <label key={name} className="w-36"><span className="label">{label}</span><input className="input" inputMode="decimal" {...register(`schemes.${i}.${name}`)} /></label>
              ))}
            </>
          )}
        </fieldset>
      ))}
      <button className="btn btn-primary" disabled={formState.isSubmitting}>Save</button>
    </form>
  );
}
