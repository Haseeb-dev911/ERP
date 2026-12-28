"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { RequiredNote } from "@/components/field";
import { useErrors } from "@/lib/use-errors";
import { problem } from "@/lib/validation";
import { authService } from "../services/auth-service";
import { AuthShell } from "./auth-shell";
import { FormError, SubmitButton, TextField } from "./auth-ui-primitives";

export function SignupForm() {
  const router = useRouter();
  const [values, setValues] = useState({ name: "", email: "", password: "", confirm: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { errors, check, show } = useErrors();
  const field = (name: keyof typeof values) => ({
    id: name, value: values[name], required: true, error: errors[name], onChange: (e: { target: { value: string } }) => setValues((v) => ({ ...v, [name]: e.target.value })),
  });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    const ok = check({
      name: problem({ required: true, minLength: 2 }, values.name),
      email: problem({ type: "email", required: true }, values.email),
      password: problem({ type: "password", required: true, minLength: 6 }, values.password),
      confirm: problem({ type: "password", required: true, check: (v) => (v === values.password ? undefined : "Passwords do not match.") }, values.confirm),
    });
    if (!ok) return;
    setBusy(true);
    const { name, email, password } = values;
    const result = await authService.signup({ name, email, password });
    setBusy(false);
    if (!result.success) {
      if (result.code === "EMAIL_EXISTS") return show({ email: result.error! });
      if (result.fields && Object.keys(result.fields).length) return show(result.fields);
      return setError(result.error!);
    }
    router.push(`/verify-email?email=${encodeURIComponent(email.trim().toLowerCase())}`);
  }

  return (
    <AuthShell title="Create your account" hint="We will email you a code to confirm it is you.">
      <form onSubmit={submit} noValidate className="space-y-4">
        <FormError message={error} />
        <TextField {...field("name")} label="Full name" autoComplete="name" />
        <TextField {...field("email")} label="Email" placeholder="Enter your email" type="email" autoComplete="email" />
        <TextField {...field("password")} label="Password (at least 6 characters)" type="password" autoComplete="new-password" />
        <TextField {...field("confirm")} label="Confirm password" type="password" autoComplete="new-password" />
        <RequiredNote />
        <SubmitButton busy={busy}>Create account</SubmitButton>
      </form>
      <p className="muted text-center">Already registered? <Link className="link" href="/login">Sign in</Link></p>
    </AuthShell>
  );
}
