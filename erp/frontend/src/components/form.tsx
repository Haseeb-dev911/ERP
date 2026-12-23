"use client";
import { useState } from "react";
import { useForm, type FieldValues, type UseFormRegisterReturn } from "react-hook-form";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import { useQueryClient } from "@tanstack/react-query";
import { Modal } from "./ui";

export interface FieldDef {
  name: string;
  label: string;
  type?: "text" | "email" | "password" | "date" | "month" | "select" | "checkbox" | "textarea" | "decimal";
  options?: { value: string; label: string }[];
  required?: boolean;
  disabled?: boolean;
  wide?: boolean;
  show?: (values: FieldValues) => boolean;
}

export function Field({ def, input, error }: { def: FieldDef; input: UseFormRegisterReturn; error?: string }) {
  const { type = "text", label, options, disabled } = def;
  const props = { ...input, id: input.name, disabled, "aria-invalid": !!error };
  return (
    <div className={def.wide || type === "textarea" ? "sm:col-span-2" : ""}>
      {type === "checkbox" ? (
        <label className="flex items-center gap-2 py-1.5"><input type="checkbox" {...props} />{label}</label>
      ) : (
        <>
          <label className="label" htmlFor={input.name}>{label}{def.required && " *"}</label>
          {type === "select" ? (
            <select className="input" {...props}>
              <option value="">Select…</option>
              {options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          ) : type === "textarea" ? (
            <textarea className="input" rows={2} {...props} />
          ) : (
            <input className="input" type={type === "decimal" ? "text" : type} inputMode={type === "decimal" ? "decimal" : undefined} {...props} />
          )}
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}

interface FormModalProps {
  title: string;
  fields: FieldDef[];
  defaults?: FieldValues;
  path: string;
  method?: string;
  submit?: string;
  extra?: (values: FieldValues) => object;
  onClose: () => void;
}

/** A dialog form posting to one endpoint. The server is the validator; its field errors show inline. */
export function FormModal({ title, fields, defaults, path, method = "POST", submit = "Save", extra, onClose }: FormModalProps) {
  const client = useQueryClient();
  const initial = Object.fromEntries(fields.map((f) => [f.name, defaults?.[f.name] ?? (f.type === "checkbox" ? false : "")]));
  const { register, handleSubmit, setError, watch, formState } = useForm<FieldValues>({ defaultValues: initial });
  const [failure, setFailure] = useState("");
  const values = watch();
  const visible = fields.filter((f) => f.show?.(values) ?? true);

  const onSubmit = handleSubmit(async (v) => {
    setFailure("");
    const body = Object.fromEntries(visible.filter((f) => !f.disabled).map((f) => [f.name, v[f.name]]));
    try {
      await api(path, method, { ...body, ...extra?.(v) });
      toast.success("Saved.");
      await client.invalidateQueries();
      onClose();
    } catch (e) {
      const errors = e instanceof ApiError ? e.errors : [];
      errors.forEach((x) => x.field && setError(x.field, { message: x.message }));
      if (!errors.some((x) => visible.some((f) => f.name === x.field))) setFailure((e as Error).message);
    }
  });

  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={onSubmit} noValidate className="grid gap-3 sm:grid-cols-2">
        {visible.map((f) => <Field key={f.name} def={f} input={register(f.name)} error={formState.errors[f.name]?.message as string} />)}
        {failure && <p className="error sm:col-span-2" role="alert">{failure}</p>}
        <div className="flex justify-end gap-2 sm:col-span-2">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={formState.isSubmitting}>{formState.isSubmitting ? "Saving…" : submit}</button>
        </div>
      </form>
    </Modal>
  );
}
