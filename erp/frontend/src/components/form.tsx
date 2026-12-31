"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useForm, useWatch, type FieldErrors, type FieldPath, type FieldValues, type UseFormRegisterReturn, type UseFormSetError, type UseFormWatch } from "react-hook-form";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import { focusFirstInvalid } from "@/lib/focus";
import { invalidateAfter } from "@/lib/query";
import { useDraft, type FormDraft } from "@/lib/use-draft";
import { isNumeric, plainNumber, problem, todayDate, type Rules } from "@/lib/validation";
import { DraftNotice } from "./draft-notice";
import { Box, controlProps, FieldError, RequiredNote, Star } from "./field";
import { Modal } from "./ui";

export interface FieldDef extends Rules {
  name: string;
  label: string;
  options?: { value: string; label: string }[];
  disabled?: boolean;
  wide?: boolean;
  show?: (values: FieldValues) => boolean;
  hint?: string;
}

export const isRequired = (def: Rules, values: FieldValues) => (typeof def.required === "function" ? def.required(values) : !!def.required);

/** Register options that run the field's rules and tidy typed numbers. */
export const fieldRules = (def: FieldDef) => ({
  validate: (value: unknown, values: FieldValues) => problem(def, value, values) ?? true,
});

export function Field({ def, input, error, required }: { def: FieldDef; input: UseFormRegisterReturn; error?: string; required?: boolean }) {
  const { type = "text", label, options, disabled } = def;
  const needed = required ?? def.required === true;
  const props = { ...input, ...controlProps(input.name, error, needed), disabled };
  const className = def.wide || type === "textarea" ? "sm:col-span-2" : "";
  if (type === "checkbox") {
    return (
      <div className={className}>
        <label className="flex items-center gap-2 py-1.5"><input type="checkbox" {...props} />{label}{needed && <Star />}</label>
        <FieldError id={input.name} error={error} />
      </div>
    );
  }
  return (
    <Box id={input.name} label={label} required={needed} error={error} hint={def.hint} className={className}>
      {type === "select" ? (
        // Remounted when the options arrive, so the form's value is selected then.
        <select key={options?.length} className="input" {...props}>
          <option value="">Select…</option>
          {options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      ) : type === "textarea" ? (
        <textarea className="input" rows={2} {...props} />
      ) : type === "money" ? (
        <div className="relative">
          <span className="muted absolute top-1/2 left-3 -translate-y-1/2 text-xs font-semibold" aria-hidden="true">Rs.</span>
          <input className="input pl-10!" inputMode="decimal" {...props} />
        </div>
      ) : (
        <input className="input" type={isNumeric(type) ? "text" : type} inputMode={isNumeric(type) ? (type === "integer" ? "numeric" : "decimal") : undefined}
          max={def.notFuture ? todayDate() : undefined} {...props} />
      )}
    </Box>
  );
}

/** Keeps the draft in step with a react-hook-form form. */
export function useAutosave<T extends FieldValues>(watch: UseFormWatch<T>, save: (values: T) => void) {
  useEffect(() => {
    const watching = watch((values) => save(structuredClone(values) as T));
    return () => watching.unsubscribe();
  }, [watch, save]);
}

/** Puts the server's field errors on their inputs. Returns what to show when none could be placed. */
export function placeErrors<T extends FieldValues>(error: unknown, setError: UseFormSetError<T>, known: (field: string) => boolean = () => true) {
  const placed = (error instanceof ApiError ? error.errors : []).filter((x) => x.field && known(x.field));
  placed.forEach((x) => setError(x.field as FieldPath<T>, { message: x.message }));
  return placed.length ? "" : (error as Error).message;
}

/** A write whose failure the form wants to show itself; on success the cache is refreshed. */
export function useSend() {
  const client = useQueryClient();
  return async (path: string, method: string, body: unknown, done: string) => {
    await api(path, method, body);
    toast.success(done);
    await invalidateAfter(client, path);
  };
}

/** Waits for any saved draft, then draws the form with it. `initial` is read once. */
export function Drafted<T>({ form, initial, children }: { form: string; initial: T; children: (draft: FormDraft<T>, initial: T) => ReactNode }) {
  const [first] = useState(initial);
  const draft = useDraft(form, first);
  return draft.ready ? children(draft, first) : <div className="skeleton h-40" aria-label="Loading" />;
}

interface FormModalProps {
  title: string;
  fields: FieldDef[];
  defaults?: FieldValues;
  path: string;
  method?: string;
  submit?: string;
  extra?: (values: FieldValues) => object;
  /** Sends the values itself, when saving takes more than one request. */
  save?: (body: Record<string, unknown>) => Promise<unknown>;
  /** For sensitive records, whose half-typed values must not be kept in the browser. */
  noDraft?: boolean;
  /** Inputs the field list cannot describe; their values come in through `extra`. */
  children?: ReactNode | ((set: (field: string, value: string) => void) => ReactNode);
  onClose: () => void;
}

/** A dialog form posting to one endpoint, with field checks, the server's field errors and a saved draft. */
export function FormModal(props: FormModalProps) {
  const { fields, defaults, path, method = "POST" } = props;
  const [initial] = useState<FieldValues>(() =>
    Object.fromEntries(fields.map((f) => [f.name, f.type === "checkbox" ? Boolean(defaults?.[f.name]) : String(defaults?.[f.name] ?? "")])));
  // Passwords are never written to disk.
  const secret = fields.some((f) => f.type === "password");
  const draft = useDraft(secret || props.noDraft ? null : `${method} ${path}`, initial);
  return (
    <Modal title={props.title} onClose={props.onClose}>
      {draft.ready ? <ModalForm {...props} method={method} initial={initial} draft={draft} /> : <div className="skeleton h-40" />}
    </Modal>
  );
}

function ModalForm({ fields, path, method, submit = "Save", extra, save, onClose, initial, draft, children }: FormModalProps & {
  method: string; initial: FieldValues; draft: FormDraft<FieldValues>;
}) {
  const client = useQueryClient();
  const form = useRef<HTMLFormElement>(null);
  const { register, handleSubmit, setError, setValue, watch, control, reset, formState } = useForm<FieldValues>({ defaultValues: draft.value, shouldFocusError: false });
  const [failure, setFailure] = useState("");
  // Re-render on typing only when a field's visibility or requirement depends on other values.
  const dynamic = fields.some((f) => f.show || typeof f.required === "function");
  const values = useWatch({ control, disabled: !dynamic }) as FieldValues;
  const visible = fields.filter((f) => f.show?.(values) ?? true);

  useAutosave(watch, draft.save);

  const invalid = (_: FieldErrors) => focusFirstInvalid(form.current);
  const onSubmit = handleSubmit(async (v) => {
    setFailure("");
    const body = Object.fromEntries(visible.filter((f) => !f.disabled).map((f) => [f.name, isNumeric(f.type) ? plainNumber(v[f.name]) : v[f.name]]));
    try {
      const all = { ...body, ...extra?.(v) };
      await (save ? save(all) : api(path, method, all));
      draft.complete();
      toast.success("Saved.");
      await invalidateAfter(client, path);
      onClose();
    } catch (e) {
      const errors = e instanceof ApiError ? e.errors : [];
      const shown = errors.filter((x) => visible.some((f) => f.name === x.field));
      shown.forEach((x) => setError(x.field!, { message: x.message }));
      // Only what no field can show goes at the bottom.
      if (!shown.length) setFailure((e as Error).message);
      else focusFirstInvalid(form.current);
    }
  }, invalid);

  return (
    <form ref={form} onSubmit={onSubmit} noValidate className="grid gap-3 sm:grid-cols-2">
      {/* A new record has nothing to fall behind; only its default dates move. */}
      <DraftNotice show={draft.restored} outdated={draft.outdated && method !== "POST"} className="sm:col-span-2" onDiscard={() => { draft.discard(); reset(initial); }} />
      {visible.map((f) => (
        <Field key={f.name} def={f} required={isRequired(f, values)} input={register(f.name, fieldRules(f))} error={formState.errors[f.name]?.message as string} />
      ))}
      {typeof children === "function" ? children((field, value) => setValue(field, value, { shouldDirty: true })) : children}
      {failure && <p className="error sm:col-span-2" role="alert">{failure}</p>}
      {fields.some((f) => f.required) && <RequiredNote className="sm:col-span-2" />}
      <div className="flex justify-end gap-2 sm:col-span-2">
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" disabled={formState.isSubmitting}>{formState.isSubmitting ? "Saving…" : submit}</button>
      </div>
    </form>
  );
}
