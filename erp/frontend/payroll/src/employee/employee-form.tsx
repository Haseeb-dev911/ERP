"use client";
import clsx from "clsx";
import { PageLink } from "@/components/page-link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useFieldArray, useForm, useWatch, type FieldValues } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { DraftNotice } from "@/components/draft-notice";
import { RequiredNote } from "@/components/field";
import { Field, fieldRules, isRequired } from "@/components/form";
import { PageHeader } from "@/components/ui";
import { api as call, ApiError } from "@/lib/api";
import { focusFirstInvalid } from "@/lib/focus";
import { fullName } from "@/lib/format";
import { invalidateAfter } from "@/lib/query";
import { useDraft, type FormDraft } from "@/lib/use-draft";
import { isNumeric, plainNumber } from "@/lib/validation";
import { useCompany, type Account, type Component, type Employee, type Master } from "../lib";
import { isBlank, panelFieldsFor, SALARY, STEPS, toForm, type Line, type Saved } from "./fields";
import { SalaryRows, type LineErrors } from "./salary-rows";
import { StepList } from "./step-list";

interface Props { employee?: Employee; departments: Master[]; designations: Master[]; accounts: Account[]; components: Component[] }

/** Waits for any saved draft of this employee, then draws the form with it. */
export function DraftedEmployee(props: Props) {
  const { api } = useCompany();
  const [initial] = useState<Saved>(() => ({ values: toForm(props.employee, props.components), step: 0, reached: 0 }));
  const draft = useDraft(`${api}/employees/${props.employee?.id ?? "new"}`, initial);
  if (!draft.ready) return <div className="skeleton h-96 max-w-3xl" aria-label="Loading" />;
  return <EmployeeForm {...props} initial={initial} draft={draft} />;
}

function EmployeeForm({ employee, departments, designations, accounts, components, initial, draft }: Props & { initial: Saved; draft: FormDraft<Saved> }) {
  const { api, page } = useCompany();
  const router = useRouter();
  const client = useQueryClient();
  const panels = useRef<(HTMLDivElement | null)[]>([]);
  const [step, setStep] = useState(Math.min(draft.value.step, STEPS.length - 1));
  const [reached, setReached] = useState(draft.value.reached);
  const [failure, setFailure] = useState("");
  const { register, handleSubmit, setError, clearErrors, control, trigger, getValues, watch, reset, formState } =
    useForm<FieldValues>({ defaultValues: draft.value.values, shouldFocusError: false });
  const rows = useFieldArray({ control, name: "components" });
  const [status, socialSecurity] = useWatch({ control, name: ["status", "socialSecurity"] });
  const conditions = { status, socialSecurity };

  // Every change, and every step, goes into the draft.
  const position = useRef({ step, reached });
  const { save } = draft;
  const keep = useCallback((values: FieldValues) => save({ values: { ...values }, ...position.current }), [save]);
  useEffect(() => {
    const watching = watch((values) => keep(values));
    return () => watching.unsubscribe();
  }, [watch, keep]);
  useEffect(() => {
    position.current = { step, reached };
    keep(getValues());
  }, [step, reached, keep, getValues]);

  const salary = components.filter((c) => c.kind !== "SYSTEM");
  const basic = components.find((c) => c.code === "E001");

  const panelFields = panelFieldsFor(departments, designations, accounts, employee);
  const allFields = panelFields.flat();

  /** Basic Salary has to be there with an amount. Returns false and says so when it is not. */
  const hasBasic = () => {
    const ok = (getValues("components") as Line[]).some((r) => r.componentId === basic?.id && plainNumber(r.rate));
    if (ok) clearErrors("components.root");
    else setError("components.root", { message: "Enter the Basic Salary amount." });
    return ok;
  };

  const show = (to: number) => {
    setStep(to);
    setReached((r) => Math.max(r, to));
  };
  const stepOf = (field: string) => (field.startsWith("components") ? SALARY : panelFields.findIndex((f) => f.some((d) => d.name === field)));
  const focusStep = (i: number) => {
    show(i);
    focusFirstInvalid(panels.current[i]);
  };

  const next = async () => {
    setFailure("");
    const names = step === SALARY ? ["components"] : panelFields[step]!.map((f) => f.name);
    const valid = await trigger(names);
    // Basic Salary is judged once the rows themselves are right.
    if (!valid || (step === SALARY && !hasBasic())) return focusStep(step);
    show(step + 1);
  };

  const submit = handleSubmit(async (values) => {
    setFailure("");
    if (!hasBasic()) return focusStep(SALARY);
    const lines = (values.components as Line[]).map((row, at) => ({ row, at })).filter(({ row }) => !isBlank(row));
    const body: FieldValues = { ...values, components: lines.map(({ row }) => ({ componentId: row.componentId, unit: plainNumber(row.unit), rate: plainNumber(row.rate) })) };
    for (const f of allFields) if (isNumeric(f.type)) body[f.name] = plainNumber(values[f.name]) || "0";
    try {
      await call(`${api}/employees${employee ? `/${employee.id}` : ""}`, employee ? "PUT" : "POST", body);
      draft.complete();
      toast.success("Employee saved.");
      await invalidateAfter(client, `${api}/employees`);
      router.push(`${page}/employees`);
    } catch (e) {
      const steps: number[] = [];
      const unplaced: string[] = [];
      for (const { field, message } of e instanceof ApiError ? e.errors : []) {
        // The server counts only the rows that were sent.
        const path = field?.replace(/^components\.(\d+)/, (_, n) => `components.${lines[Number(n)]?.at ?? n}`);
        const at = path ? stepOf(path) : -1;
        if (at < 0) unplaced.push(message);
        else {
          setError(path === "components" ? "components.root" : path!, { message });
          steps.push(at);
        }
      }
      if (steps.length) focusStep(Math.min(...steps));
      if (!steps.length || unplaced.length) setFailure(unplaced.join(" ") || (e as Error).message);
    }
  }, (errors) => {
    const steps = Object.keys(errors).map(stepOf).filter((i) => i >= 0);
    if (steps.length) focusStep(Math.min(...steps));
  });

  const last = step === STEPS.length - 1;
  const errorAt = (name: string) => formState.errors[name]?.message as string | undefined;
  const lineErrors = formState.errors.components as unknown as LineErrors | undefined;

  return (
    <>
      <PageLink className="link" href={`${page}/employees`}>← Employees</PageLink>
      <PageHeader title={employee ? `${employee.code} · ${fullName(employee)}` : "New employee"} />
      <StepList step={step} reached={reached} anyStep={!!employee} onShow={show} />
      {/* Enter moves to the next step; only the last one saves a new employee. */}
      <form noValidate className="card max-w-3xl p-5" onSubmit={(e) => {
        if (employee || last) return void submit(e);
        e.preventDefault();
        void next();
      }}>
        <DraftNotice show={draft.restored} outdated={!!employee && draft.outdated} className="mb-4" onDiscard={() => {
          draft.discard();
          reset(initial.values);
          setStep(0);
          setReached(0);
          setFailure("");
        }} />
        <RequiredNote className="mb-3" />
        {panelFields.map((fields, i) => (
          <div key={STEPS[i]} ref={(node) => void (panels.current[i] = node)} className={step !== i ? "hidden" : i === SALARY ? "space-y-3" : "grid gap-3 sm:grid-cols-2"}>
            {fields.map((f) => (
              <Field key={f.name} def={f} required={isRequired(f, conditions)} input={register(f.name, fieldRules(f))} error={errorAt(f.name)} />
            ))}
            {i === SALARY && <SalaryRows rows={rows} register={register} errors={lineErrors} components={salary} />}
          </div>
        ))}
        {failure && <p className="error mt-4" role="alert">{failure}</p>}
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          <span className="muted mr-auto text-xs">Step {step + 1} of {STEPS.length}</span>
          <PageLink className="btn" href={`${page}/employees`}>Cancel</PageLink>
          {step > 0 && <button type="button" className="btn" onClick={() => show(step - 1)}>Previous</button>}
          {!last && <button type="button" key="next" className={clsx("btn", !employee && "btn-primary")} onClick={() => void next()}>Next</button>}
          {(last || employee) && (
            // A separate key: the Next button must never turn into a submit button mid-click.
            <button type="submit" key="save" className="btn btn-primary" disabled={formState.isSubmitting}>{formState.isSubmitting ? "Saving…" : "Save employee"}</button>
          )}
        </div>
      </form>
    </>
  );
}
