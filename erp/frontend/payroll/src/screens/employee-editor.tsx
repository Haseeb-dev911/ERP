"use client";
import clsx from "clsx";
import { Check } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useFieldArray, useForm, useWatch, type FieldValues } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { DraftNotice } from "@/components/draft-notice";
import { Box, controlProps, FieldError, RequiredNote } from "@/components/field";
import { Field, fieldRules, isRequired, type FieldDef } from "@/components/form";
import { PageHeader } from "@/components/ui";
import { api as call, ApiError } from "@/lib/api";
import { focusFirstInvalid } from "@/lib/focus";
import { fullName, trim } from "@/lib/format";
import { invalidateAfter, useGet } from "@/lib/query";
import { useDraft, type FormDraft } from "@/lib/use-draft";
import { isNumeric, plainNumber, problem } from "@/lib/validation";
import { accountOptions, options, useCompany, useList, type Account, type Component, type Employee, type Master } from "../lib";

const STEPS = ["Personal information", "Employment", "Salary", "Tax & payments"];
const SALARY = 2;
const TITLES = ["Mr.", "Mrs.", "Ms.", "Miss", "Dr.", "Prof.", "Mx."];
const CHECKS = ["incomeTax", "eobi", "socialSecurity", "providentFund", "taxMonthlyOnly"];
const DATES = ["dateOfBirth", "joiningDate", "payrollStartDate", "leavingDate", "openingTaxDate"];
const TEXT = ["externalCode", "title", "firstName", "lastName", "fatherName", "gender", "cnic", "mobile", "email", "address", "remarks",
  "departmentId", "designationId", "netSalaryAccountId", "status", "lateAllowed", "lateRate", "ntn", "eobiNumber", "ssNumber", "province",
  "openingTaxable", "openingTax", "paymentMethod", "bankName", "accountTitle", "accountNumber"];
const DEFAULTS: FieldValues = { status: "ACTIVE", lateAllowed: "0", lateRate: "0", openingTaxable: "0", openingTax: "0" };
const PROVINCES = ["AZAD JAMMU AND KASHMIR", "BALOCHISTAN", "CAPITAL TERRITORY", "GILGIT BALTISTAN", "KHYBER PAKHTUNKHWA", "PUNJAB", "SINDH"];
const same = (v: string) => ({ value: v, label: v });

interface Line { componentId: string; unit: string; rate: string }
interface Saved { values: FieldValues; step: number; reached: number }

const blankLine = (): Line => ({ componentId: "", unit: "1", rate: "" });
/** A row nobody filled in. It is left out instead of being sent and rejected. */
const isBlank = (line?: Line) => !line?.componentId && !plainNumber(line?.rate);

function toForm(e: Employee | undefined, components: Component[]): FieldValues {
  const values: FieldValues = {};
  for (const k of TEXT) values[k] = String(e?.[k] ?? DEFAULTS[k] ?? "");
  for (const k of DATES) values[k] = String(e?.[k] ?? "").slice(0, 10);
  for (const k of CHECKS) values[k] = Boolean(e?.[k]);
  values.lateRate = trim(values.lateRate);
  const basic = components.find((c) => c.code === "E001");
  values.components = e
    ? e.components.map((c) => ({ componentId: c.componentId, unit: trim(c.unit), rate: trim(c.rate) }))
    : [{ componentId: basic?.id ?? "", unit: "1", rate: "" }];
  return values;
}

export function EmployeeEditor() {
  const { api } = useCompany();
  const { employeeId } = useParams<{ employeeId: string }>();
  const isNew = employeeId === "new";
  const employee = useGet<Employee>(`${api}/employees/${employeeId}`, !isNew, { fresh: true });
  const departments = useList<Master>("departments");
  const designations = useList<Master>("designations");
  const accounts = useList<Account>("accounts");
  const components = useList<Component>("components");

  const error = [employee, departments, designations, accounts, components].find((q) => q.error && !q.data)?.error;
  if (error) return <p className="error">{error.message}</p>;
  // The form copies the record once, so wait for a current copy of it.
  if ((!isNew && !(employee.data && employee.isFetchedAfterMount)) || !departments.data || !designations.data || !accounts.data || !components.data) {
    return <div className="skeleton h-96 max-w-3xl" aria-label="Loading" />;
  }
  return (
    <Drafted key={employeeId} employee={isNew ? undefined : employee.data} departments={departments.data} designations={designations.data}
      accounts={accounts.data} components={components.data} />
  );
}

interface Props { employee?: Employee; departments: Master[]; designations: Master[]; accounts: Account[]; components: Component[] }

function Drafted(props: Props) {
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

  const active = (list: Master[]) => options(list.filter((m) => m.active || m.id === employee?.departmentId || m.id === employee?.designationId), (m) => m.id, (m) => m.name);
  const salary = components.filter((c) => c.kind !== "SYSTEM");
  const basic = components.find((c) => c.code === "E001");

  const panelFields: FieldDef[][] = [
    [
      { name: "title", label: "Title", type: "select", options: TITLES.map(same) }, { name: "firstName", label: "First name", required: true },
      { name: "lastName", label: "Last name" }, { name: "fatherName", label: "Father's name" },
      { name: "gender", label: "Gender", type: "select", required: true, options: ["Male", "Female", "Other"].map(same) },
      { name: "dateOfBirth", label: "Date of birth", type: "date", required: true, notFuture: true }, { name: "cnic", label: "CNIC" },
      { name: "mobile", label: "Mobile" }, { name: "email", label: "Email", type: "email" }, { name: "externalCode", label: "External code" },
      { name: "address", label: "Address", type: "textarea" }, { name: "remarks", label: "Remarks", type: "textarea" },
    ],
    [
      { name: "departmentId", label: "Department", type: "select", required: true, options: active(departments) },
      { name: "designationId", label: "Designation", type: "select", required: true, options: active(designations) },
      { name: "joiningDate", label: "Joining date", type: "date", required: true },
      { name: "payrollStartDate", label: "Payroll start date", type: "date", required: true },
      { name: "status", label: "Status", type: "select", required: true, options: [{ value: "ACTIVE", label: "Active" }, { value: "INACTIVE", label: "Inactive" }, { value: "TERMINATED", label: "Terminated" }] },
      { name: "leavingDate", label: "Leaving date", type: "date", required: (v) => v.status !== "ACTIVE" },
      { name: "lateAllowed", label: "Late arrivals allowed per month", type: "integer", max: 31 },
      { name: "lateRate", label: "Deduction per extra late arrival (PKR)", type: "money", hint: "Deducted for each late arrival above the monthly allowance." },
    ],
    [],
    [
      { name: "netSalaryAccountId", label: "Net salary account", type: "select", required: true, options: accountOptions(accounts) },
      { name: "paymentMethod", label: "Payment method", type: "select", options: ["Bank transfer", "Cash", "Cheque"].map(same) },
      { name: "bankName", label: "Bank name" }, { name: "accountTitle", label: "Account title" }, { name: "accountNumber", label: "Account number / IBAN" },
      { name: "incomeTax", label: "Deduct income tax", type: "checkbox" },
      { name: "taxMonthlyOnly", label: "Tax on monthly pay only (no year-to-date catch-up)", type: "checkbox" },
      { name: "ntn", label: "NTN" }, { name: "openingTaxDate", label: "Opening tax figures as of", type: "date" },
      { name: "openingTaxable", label: "Opening taxable income (PKR)", type: "decimal" },
      { name: "openingTax", label: "Opening tax already paid (PKR)", type: "decimal" },
      { name: "eobi", label: "EOBI member", type: "checkbox" }, { name: "eobiNumber", label: "EOBI number" },
      { name: "socialSecurity", label: "Social security member", type: "checkbox" }, { name: "ssNumber", label: "Social security number" },
      { name: "province", label: "Province", type: "select", options: PROVINCES.map(same), required: (v) => !!v.socialSecurity },
      { name: "providentFund", label: "Provident fund member", type: "checkbox" },
    ],
  ];
  const allFields = panelFields.flat();

  /** Row rules. A blank row passes; it is dropped when saving. */
  const line = (i: number, check: (row: Line, all: Line[]) => string | undefined) => ({
    validate: (_: unknown, values: FieldValues) => {
      const all = values.components as Line[];
      return (all[i] && !isBlank(all[i]) && check(all[i], all)) || true;
    },
  });
  const lineRules = (i: number) => ({
    componentId: line(i, (row, all) =>
      !row.componentId ? "Select a component." : all.findIndex((x) => x.componentId === row.componentId) !== i ? "Each component can be added once." : undefined),
    unit: line(i, (row) => problem({ type: "decimal", required: true }, row.unit)),
    rate: line(i, (row) => problem({ type: "decimal", required: true }, row.rate)),
  });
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
  const lineErrors = formState.errors.components as unknown as (Record<string, { message?: string }> & { root?: { message?: string } }) | undefined;

  return (
    <>
      <Link className="link" href={`${page}/employees`}>← Employees</Link>
      <PageHeader title={employee ? `${employee.code} · ${fullName(employee)}` : "New employee"} />
      <ol className="mb-4 grid max-w-3xl gap-2 sm:grid-cols-4" aria-label="Steps">
        {STEPS.map((name, i) => {
          const open = !!employee || i <= reached;
          return (
            <li key={name}>
              <button type="button" className={clsx("step", i === step && "step-current", open && i < reached && "step-done")} disabled={!open}
                aria-current={i === step ? "step" : undefined} onClick={() => show(i)}>
                <span className="step-number">{i < reached && i !== step ? <Check size={13} /> : i + 1}</span>{name}
              </button>
            </li>
          );
        })}
      </ol>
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
            {i === SALARY && (
              <>
                <p className="muted">Monthly amounts in rupees. Each line is unit × rate; Basic Salary is required.</p>
                {rows.fields.map((row, n) => {
                  const id = (field: string) => `components.${n}.${field}`;
                  const bad = (field: string) => lineErrors?.[n] && (lineErrors[n] as unknown as Record<string, { message?: string }>)[field]?.message;
                  const rules = lineRules(n);
                  return (
                    <div key={row.id} className="grid items-start gap-2 sm:grid-cols-[1fr_6rem_10rem_auto]">
                      <Box id={id("componentId")} label="Component" required error={bad("componentId")}>
                        <select className="input" {...register(`components.${n}.componentId`, rules.componentId)} {...controlProps(id("componentId"), bad("componentId"), true)}>
                          <option value="">Select…</option>
                          {salary.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.kind.toLowerCase()})</option>)}
                        </select>
                      </Box>
                      <Box id={id("unit")} label="Unit" required error={bad("unit")}>
                        <input className="input" inputMode="decimal" {...register(`components.${n}.unit`, rules.unit)} {...controlProps(id("unit"), bad("unit"), true)} />
                      </Box>
                      <Box id={id("rate")} label="Rate (PKR)" required error={bad("rate")}>
                        <input className="input" inputMode="decimal" {...register(`components.${n}.rate`, rules.rate)} {...controlProps(id("rate"), bad("rate"), true)} />
                      </Box>
                      <button type="button" className="btn btn-danger sm:mt-[1.45rem]" disabled={rows.fields.length === 1} onClick={() => rows.remove(n)}>Remove</button>
                    </div>
                  );
                })}
                <FieldError id="components" error={lineErrors?.root?.message} />
                <button type="button" className="btn" onClick={() => rows.append(blankLine(), { shouldFocus: false })}>Add another component</button>
              </>
            )}
          </div>
        ))}
        {failure && <p className="error mt-4" role="alert">{failure}</p>}
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          <span className="muted mr-auto text-xs">Step {step + 1} of {STEPS.length}</span>
          <Link className="btn" href={`${page}/employees`}>Cancel</Link>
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
