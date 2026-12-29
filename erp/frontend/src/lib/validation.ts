/**
 * Quick checks that mirror the server's rules, so problems show before a round trip.
 * The server validates everything again and stays the authority.
 */
export type FieldType = "text" | "email" | "password" | "date" | "time" | "month" | "select" | "checkbox" | "textarea" | "decimal" | "money" | "integer";

type Values = Record<string, unknown>;

export interface Rules {
  type?: FieldType;
  required?: boolean | ((values: Values) => boolean);
  /** Must be above zero. */
  positive?: boolean;
  max?: number;
  notFuture?: boolean;
  minLength?: number;
  check?: (value: string, values: Values) => string | undefined;
}

/** What a typed number means: "90,000" is 90000. */
export const plainNumber = (v: unknown) => String(v ?? "").replaceAll(",", "").trim();
export const isNumeric = (type?: FieldType) => type === "decimal" || type === "money" || type === "integer";

const NUMBERS = {
  money: [/^\d{1,11}(\.\d{1,2})?$/, "Enter an amount such as 500 or 500.50."],
  decimal: [/^\d{1,11}(\.\d{1,4})?$/, "Enter a positive number."],
  integer: [/^\d+$/, "Enter a whole number."],
} as const;

export const todayDate = () => new Date().toLocaleDateString("en-CA");

export function problem(rules: Rules, value: unknown, values: Values = {}): string | undefined {
  const { type = "text" } = rules;
  const required = typeof rules.required === "function" ? rules.required(values) : rules.required;
  if (type === "checkbox") return required && !value ? "Tick this box to continue." : undefined;
  const text = isNumeric(type) ? plainNumber(value) : type === "password" ? String(value ?? "") : String(value ?? "").trim();
  if (!text) return required ? (type === "select" ? "Select an option." : "This field is required.") : undefined;
  if (type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return "Enter a valid email address.";
  if (type === "date" && (Number.isNaN(Date.parse(text)) || !new Date(text).toISOString().startsWith(text))) return "Use a valid date.";
  if (rules.notFuture && text > todayDate()) return "This date cannot be in the future.";
  if (type === "money" || type === "decimal" || type === "integer") {
    const [pattern, message] = NUMBERS[type];
    if (!pattern.test(text)) return message;
    if (rules.positive && Number(text) <= 0) return "Must be more than zero.";
    if (rules.max !== undefined && Number(text) > rules.max) return `Cannot exceed ${rules.max}.`;
  }
  if (rules.minLength && text.length < rules.minLength) return `Use at least ${rules.minLength} characters.`;
  return rules.check?.(text, values);
}
