import { useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { DraftNotice } from "@/components/draft-notice";
import { Box, controlProps, RequiredNote } from "@/components/field";
import { placeErrors, useAutosave, useSend } from "@/components/form";
import { focusFirstInvalid } from "@/lib/focus";
import type { FormDraft } from "@/lib/use-draft";
import { plainNumber } from "@/lib/validation";
import { useCompany } from "../lib";
import { amountRule, SLAB, type Row } from "./fields";

export interface SlabForm { slabs: Row[] }

export function SlabsForm({ year, draft, initial }: { year: number; draft: FormDraft<SlabForm>; initial: SlabForm }) {
  const { api } = useCompany();
  const send = useSend();
  const [failure, setFailure] = useState("");
  const { register, control, handleSubmit, setError, watch, reset, formState } = useForm<SlabForm>({ defaultValues: draft.value, shouldFocusError: false });
  const list = useFieldArray({ control, name: "slabs" });
  useAutosave(watch, draft.save);
  const submit = handleSubmit(async (values) => {
    setFailure("");
    const slabs = values.slabs.map((row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, plainNumber(v)])));
    try {
      await send(`${api}/rates/tax-slabs`, "PUT", { taxYear: year, slabs }, "Tax slabs saved.");
      draft.commit(values);
    } catch (e) {
      setFailure(placeErrors(e, setError));
      focusFirstInvalid();
    }
  }, () => focusFirstInvalid());
  return (
    <form noValidate onSubmit={submit} className="card max-w-3xl space-y-2 p-5">
      <DraftNotice show={draft.restored} outdated={draft.outdated} onDiscard={() => { draft.discard(); reset(initial); }} />
      {!list.fields.length && <p className="muted">No slabs for this year. Income tax is not calculated until you add them.</p>}
      {list.fields.map((row, i) => (
        <div key={row.id} className="grid grid-cols-2 items-start gap-2 sm:grid-cols-[1fr_1fr_1fr_1fr_auto]">
          {SLAB.map(([name, label]) => {
            const path = `slabs.${i}.${name}` as const;
            const error = formState.errors.slabs?.[i]?.[name]?.message;
            const required = name !== "toAmount";
            return (
              <Box key={name} id={path} label={label} required={required} error={error}>
                <input className="input" inputMode="decimal" {...register(path, amountRule({ type: "decimal", required, max: name === "ratePercent" ? 100 : undefined }))}
                  {...controlProps(path, error, required)} />
              </Box>
            );
          })}
          <button type="button" className="btn btn-danger mt-[1.45rem]" onClick={() => list.remove(i)}>Remove</button>
        </div>
      ))}
      {failure && <p className="error" role="alert">{failure}</p>}
      {list.fields.length > 0 && <RequiredNote />}
      <div className="flex justify-between pt-2">
        <button type="button" className="btn" onClick={() => list.append({ fromAmount: "", toAmount: "", fixedTax: "0", ratePercent: "" })}>Add slab</button>
        <button className="btn btn-primary" disabled={formState.isSubmitting}>Save slabs</button>
      </div>
    </form>
  );
}
