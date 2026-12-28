import { useState } from "react";
import { useForm } from "react-hook-form";
import { DraftNotice } from "@/components/draft-notice";
import { Box, controlProps, RequiredNote } from "@/components/field";
import { placeErrors, useAutosave, useSend } from "@/components/form";
import { focusFirstInvalid } from "@/lib/focus";
import type { FormDraft } from "@/lib/use-draft";
import { plainNumber, type Rules } from "@/lib/validation";
import { useCompany } from "../lib";
import { amountRule, STATUTORY, type Row } from "./fields";

const statutoryRules = (name: string): Rules =>
  name === "unpaidDayDivisor" ? { type: "integer", required: true, max: 31 } : { type: "decimal", required: true, max: name.endsWith("Rate") ? 100 : undefined };

export function StatutoryForm({ draft, initial }: { draft: FormDraft<Row>; initial: Row }) {
  const { api } = useCompany();
  const send = useSend();
  const [failure, setFailure] = useState("");
  const { register, handleSubmit, setError, watch, reset, formState } = useForm<Row>({ defaultValues: draft.value, shouldFocusError: false });
  useAutosave(watch, draft.save);
  const submit = handleSubmit(async (values) => {
    setFailure("");
    try {
      await send(`${api}/rates/statutory`, "PUT", Object.fromEntries(Object.entries(values).map(([k, v]) => [k, plainNumber(v)])), "Rates saved.");
      draft.commit(values);
    } catch (e) {
      setFailure(placeErrors(e, setError));
      focusFirstInvalid();
    }
  }, () => focusFirstInvalid());
  return (
    <form noValidate onSubmit={submit} className="card grid max-w-3xl gap-3 p-5 sm:grid-cols-3">
      <DraftNotice show={draft.restored} outdated={draft.outdated} className="sm:col-span-3" onDiscard={() => { draft.discard(); reset(initial); }} />
      {STATUTORY.map(([name, label]) => {
        const error = formState.errors[name]?.message;
        return (
          <Box key={name} id={name} label={label} required error={error}>
            <input className="input" inputMode="decimal" {...register(name, amountRule(statutoryRules(name)))} {...controlProps(name, error, true)} />
          </Box>
        );
      })}
      {failure && <p className="error sm:col-span-3" role="alert">{failure}</p>}
      <RequiredNote className="self-center sm:col-span-2" />
      <div className="flex justify-end"><button className="btn btn-primary" disabled={formState.isSubmitting}>Save rates</button></div>
    </form>
  );
}
