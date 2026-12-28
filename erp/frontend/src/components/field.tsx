import type { ReactNode } from "react";

/** A label, the control, and its error directly below. */
export function Box({ id, label, required, error, hint, className, children }: {
  id: string; label: ReactNode; required?: boolean; error?: string; hint?: ReactNode; className?: string; children: ReactNode;
}) {
  return (
    <div className={className}>
      <label className="label" htmlFor={id}>{label}{required && <Star />}</label>
      {children}
      {hint && <p className="muted mt-1 text-xs">{hint}</p>}
      <FieldError id={id} error={error} />
    </div>
  );
}

export const Star = () => <span className="required-mark" aria-hidden="true"> *</span>;

export const FieldError = ({ id, error }: { id: string; error?: string }) =>
  error ? <p className="error" id={`${id}-error`} role="alert">{error}</p> : null;

/** What a control needs so it looks and reads as required or invalid. */
export const controlProps = (id: string, error?: string, required?: boolean) => ({
  id,
  "aria-invalid": error ? true : undefined,
  "aria-describedby": error ? `${id}-error` : undefined,
  "aria-required": required || undefined,
});

export const RequiredNote = ({ className = "" }: { className?: string }) => (
  <p className={`muted text-xs ${className}`}><Star /> Required field</p>
);
