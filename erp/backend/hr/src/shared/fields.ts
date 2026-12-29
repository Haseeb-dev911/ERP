import { z, type ZodType } from "zod";
import { amount, decimal } from "../../../src/shared/validation";

/**
 * One description of a form field. The server builds its validator from it and the frontend draws
 * the form from the same list, so the two cannot drift apart.
 */
export interface FieldSpec {
  name: string;
  label: string;
  type?: "text" | "textarea" | "email" | "date" | "time" | "integer" | "decimal" | "money" | "checkbox" | "select";
  required?: boolean;
  /** Fixed choices of a select. */
  options?: readonly string[];
  /** Where a select's choices come from. Fields named `...Id` hold an id; other list fields hold the name. */
  source?: "employee" | "parent" | `list:${string}` | `policy:${string}`;
  max?: number;
  wide?: boolean;
}

function fieldSchema(f: FieldSpec): ZodType {
  const type = f.type ?? "text";
  if (type === "checkbox") return z.boolean().default(false);
  let base: ZodType;
  if (type === "email") base = z.email("Enter a valid email.").max(200);
  else if (type === "date") base = z.iso.date("Use a valid date.");
  else if (type === "time") base = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time such as 09:00.");
  else if (type === "integer") base = z.coerce.number("Enter a whole number.").int("Enter a whole number.").min(0, "Cannot be negative.").max(f.max ?? 100_000);
  else if (type === "money") base = amount;
  else if (type === "decimal") base = decimal;
  else if (type === "select" && f.options) base = z.enum(f.options as [string, ...string[]], "Select an option.");
  else if (f.source === "employee" || f.source === "parent" || (f.source && f.name.endsWith("Id"))) base = z.uuid("Select an option.");
  else base = z.string().trim().max(f.max ?? (type === "textarea" ? 1000 : 200));
  // An empty box means "not provided"; a required field then reports that it is required.
  return z.preprocess(
    (v) => (v === "" || v === null || (typeof v === "string" && !v.trim()) ? undefined : v),
    f.required ? z.unknown().refine((v): boolean => v !== undefined, { message: "Required.", abort: true }).pipe(base as ZodType<unknown, unknown>) : base.optional(),
  );
}

export const schemaFrom = (fields: readonly FieldSpec[]) => z.strictObject(Object.fromEntries(fields.map((f) => [f.name, fieldSchema(f)])));

/** Parsed values without the fields left empty. */
export const compact = (values: Record<string, unknown>) => Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined));
