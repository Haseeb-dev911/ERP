"use client";
import { AlertCircle, Eye, EyeOff, Loader2, Wallet } from "lucide-react";
import Link from "next/link";
import { useRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { controlProps, FieldError, Star } from "@/components/field";

export function Brand() {
  return (
    <Link href="/login" className="inline-flex items-center gap-2.5 text-base font-bold tracking-tight">
      <span className="grid size-9 place-items-center rounded-xl" style={{ background: "var(--accent)", color: "var(--accent-ink)" }}><Wallet size={18} /></span>
      ERP Payroll
    </Link>
  );
}

export function TextField({ label, id, error, extra, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; id: string; error?: string; extra?: ReactNode }) {
  const [visible, setVisible] = useState(false);
  const password = props.type === "password";
  return (
    <div>
      <div className="flex justify-between"><label className="label" htmlFor={id}>{label}{props.required && <Star />}</label>{extra}</div>
      <div className="relative">
        <input name={id} className={`input ${password ? "pr-10" : ""}`} {...props} {...controlProps(id, error, props.required)} type={password && visible ? "text" : props.type} />
        {password && (
          <button type="button" className="muted absolute inset-y-0 right-0 grid w-10 cursor-pointer place-items-center" onClick={() => setVisible(!visible)}
            aria-label={visible ? "Hide password" : "Show password"}>{visible ? <EyeOff size={16} /> : <Eye size={16} />}</button>
        )}
      </div>
      <FieldError id={id} error={error} />
    </div>
  );
}

/** Six boxes backed by one input, so paste and autofill work. */
export function CodeInput({ value, onChange, disabled, error }: { value: string; onChange: (code: string) => void; disabled?: boolean; error?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  return (
    <div>
      <label className="label" htmlFor="code">6-digit code<Star /></label>
      <div className="relative" onClick={() => input.current?.focus()}>
        <input ref={input} {...controlProps("code", error, true)} className="absolute inset-0 w-full opacity-0" inputMode="numeric" autoComplete="one-time-code" maxLength={6} disabled={disabled}
          value={value} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))} />
        <div className="pointer-events-none grid grid-cols-6 gap-2" aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => {
            const active = focused && i === Math.min(value.length, 5);
            return (
              <span key={i} className="grid h-12 place-items-center rounded-xl border font-mono text-xl font-semibold transition"
                style={{ borderColor: error ? "var(--danger)" : active ? "var(--accent)" : "var(--line)", background: "var(--surface)", transform: active ? "translateY(-2px)" : undefined }}>
                {value[i] ?? ""}
              </span>
            );
          })}
        </div>
      </div>
      <FieldError id="code" error={error} />
    </div>
  );
}

export const FormError = ({ message }: { message?: string }) =>
  message ? (
    <p role="alert" className="pop flex items-start gap-2 rounded-xl p-3 text-[13px]" style={{ color: "var(--danger)", background: "color-mix(in srgb, var(--danger) 10%, transparent)" }}>
      <AlertCircle size={16} className="mt-0.5 shrink-0" />{message}
    </p>
  ) : null;

export const SubmitButton = ({ busy, children, disabled }: { busy: boolean; children: ReactNode; disabled?: boolean }) => (
  <button className="btn btn-primary w-full !py-2.5" disabled={busy || disabled}>
    {busy && <Loader2 size={15} className="animate-spin" />}{children}
  </button>
);
