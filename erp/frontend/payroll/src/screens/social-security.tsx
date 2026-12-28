"use client";
import { useState } from "react";
import { useForm, useFieldArray, useWatch } from "react-hook-form";
import { DraftNotice } from "@/components/draft-notice";
import { Box, controlProps, RequiredNote } from "@/components/field";
import { Drafted, placeErrors, useAutosave, useSend } from "@/components/form";
import { PageHeader } from "@/components/ui";
import { trim } from "@/lib/format";
import { focusFirstInvalid } from "@/lib/focus";
import { useGet } from "@/lib/query";
import type { FormDraft } from "@/lib/use-draft";
import { plainNumber, problem } from "@/lib/validation";
import { useCompany } from "../lib";

interface Scheme {
  province: string; active: boolean; type: "FLAT_RATE" | "FIXED"; employeeRate: string; employerRate: string;
  wageCeiling: string; employeeAmount: string; employerAmount: string;
}
const FLAT = [["employeeRate", "Employee %"], ["employerRate", "Employer %"], ["wageCeiling", "Wage ceiling"]] as const;
const FIXED = [["employeeAmount", "Employee amount"], ["employerAmount", "Employer amount"]] as const;

export function SocialSecurity() {
  const { api } = useCompany();
  const q = useGet<Scheme[]>(`${api}/rates/social-security`, true, { fresh: true });
  return (
    <>
      <PageHeader title="Social security" hint="Set up the provinces your employees belong to." />
      {q.data && q.isFetchedAfterMount ? (
        <Drafted<Form> form={`${api}/rates/social-security`} initial={toForm(q.data)}>
          {(draft, initial) => <Schemes draft={draft} initial={initial} />}
        </Drafted>
      ) : <p className="muted">{q.error?.message ?? "Loading…"}</p>}
    </>
  );
}

const toForm = (data: Scheme[]) => ({
  schemes: data.map((s) => ({
    province: s.province, active: s.active, type: s.type, employeeRate: trim(s.employeeRate), employerRate: trim(s.employerRate),
    wageCeiling: trim(s.wageCeiling), employeeAmount: trim(s.employeeAmount), employerAmount: trim(s.employerAmount),
  })),
});
type Form = ReturnType<typeof toForm>;

function Schemes({ draft, initial }: { draft: FormDraft<Form>; initial: Form }) {
  const { api } = useCompany();
  const send = useSend();
  const [failure, setFailure] = useState("");
  const { register, control, handleSubmit, setError, watch, reset, formState } = useForm<Form>({ defaultValues: draft.value, shouldFocusError: false });
  const list = useFieldArray({ control, name: "schemes" });
  const values = useWatch({ control, name: "schemes" });
  useAutosave(watch, draft.save);
  const submit = handleSubmit(async (v) => {
    setFailure("");
    const schemes = v.schemes.map((row) => ({
      ...row, ...Object.fromEntries([...FLAT, ...FIXED].map(([name]) => [name, plainNumber(row[name]) || "0"])),
    }));
    try {
      await send(`${api}/rates/social-security`, "PUT", { schemes }, "Social security saved.");
      draft.commit(v);
    } catch (e) {
      setFailure(placeErrors(e, setError));
      focusFirstInvalid();
    }
  }, () => focusFirstInvalid());
  return (
    <form noValidate onSubmit={submit} className="max-w-4xl space-y-2">
      <DraftNotice show={draft.restored} outdated={draft.outdated} onDiscard={() => { draft.discard(); reset(initial); }} />
      {list.fields.map((row, i) => (
        <fieldset key={row.id} className="card flex flex-wrap items-start gap-3 p-4">
          <label className="flex w-full items-center gap-2 font-semibold"><input type="checkbox" {...register(`schemes.${i}.active`)} />{row.province}</label>
          {values[i]?.active && (
            <>
              <label><span className="label">Type</span>
                <select className="input" {...register(`schemes.${i}.type`)}><option value="FLAT_RATE">Percentage</option><option value="FIXED">Fixed amount</option></select>
              </label>
              {(values[i]?.type === "FIXED" ? FIXED : FLAT).map(([name, label]) => {
                const path = `schemes.${i}.${name}` as const;
                const error = formState.errors.schemes?.[i]?.[name]?.message;
                return (
                  <Box key={name} id={path} label={label} required error={error} className="w-36">
                    <input className="input" inputMode="decimal" {...register(path, { validate: (v: unknown) => problem({ type: "decimal", required: true, max: name.endsWith("Rate") ? 100 : undefined }, v) ?? true, shouldUnregister: false })}
                      {...controlProps(path, error, true)} />
                  </Box>
                );
              })}
            </>
          )}
        </fieldset>
      ))}
      {failure && <p className="error" role="alert">{failure}</p>}
      <div className="flex items-center gap-4">
        <button className="btn btn-primary" disabled={formState.isSubmitting}>Save</button>
        {values.some((v) => v.active) && <RequiredNote />}
      </div>
    </form>
  );
}
