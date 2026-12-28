"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useErrors } from "@/lib/use-errors";
import { problem } from "@/lib/validation";
import { authService } from "../services/auth-service";
import { AuthShell } from "./auth-shell";
import { FormError, SubmitButton, TextField } from "./auth-ui-primitives";

export function ForgotPasswordForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { errors, check, show } = useErrors();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!check({ email: problem({ type: "email", required: true }, email) })) return;
    setBusy(true);
    const result = await authService.forgotPassword(email);
    setBusy(false);
    if (!result.success) return result.fields?.email ? show(result.fields) : setError(result.error!);
    toast.success("If that account exists, a code is on its way.");
    router.push(`/reset-password?email=${encodeURIComponent(email.trim().toLowerCase())}`);
  }

  return (
    <AuthShell title="Forgot your password?" hint="We will email you a reset code and link.">
      <form onSubmit={submit} noValidate className="space-y-4">
        <FormError message={error} />
        <TextField id="email" required error={errors.email} label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <SubmitButton busy={busy}>Send reset code</SubmitButton>
      </form>
      <p className="text-center"><Link className="link" href="/login">Back to sign in</Link></p>
    </AuthShell>
  );
}
