"use client";
import { useState } from "react";
import { ApiError } from "./api";
import { focusFirstInvalid } from "./focus";

/** Field errors for the few forms that keep their values in plain state. */
export function useErrors() {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const show = (next: Record<string, string>, form?: ParentNode | null) => {
    setErrors(next);
    focusFirstInvalid(form);
  };
  return {
    errors,
    /** Keeps the entries that have a message. True when there are none. */
    check(found: Record<string, string | false | undefined>, form?: ParentNode | null) {
      const next = Object.fromEntries(Object.entries(found).filter(([, message]) => message)) as Record<string, string>;
      if (Object.keys(next).length) show(next, form);
      else setErrors({});
      return !Object.keys(next).length;
    },
    show,
    clear: () => setErrors({}),
  };
}

/** The server's field errors by field name. */
export const serverErrors = (e: unknown) =>
  Object.fromEntries((e instanceof ApiError ? e.errors : []).flatMap((x) => (x.field ? [[x.field, x.message]] : [])));
