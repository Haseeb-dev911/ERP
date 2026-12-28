"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { RequiredNote } from "@/components/field";
import { useErrors } from "@/lib/use-errors";
import { problem } from "@/lib/validation";
import { authService } from "../services/auth-service";
import { AuthShell } from "./auth-shell";
import { CodeInput, FormError, SubmitButton, TextField } from "./auth-ui-primitives";

export function ResetPasswordForm() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const known = params.get("email") ?? "";
  const [email, setEmail] = useState(known);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { errors, check, show } = useErrors();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    const ok = check({
      email: !token && problem({ type: "email", required: true }, email),
      code: !token && code.length !== 6 && "Enter the 6-digit code.",
      password: problem({ type: "password", required: true, minLength: 6 }, password),
      confirm: problem({ type: "password", required: true, check: (v) => (v === password ? undefined : "Passwords do not match.") }, confirm),
    });
    if (!ok) return;
    setBusy(true);
    const body = { ...(token ? { token } : { email, code }), password };
    const result = await authService.resetPassword(body);
    setBusy(false);
    if (!result.success) return result.fields?.code || result.fields?.password ? show(result.fields) : setError(result.error!);
    toast.success("Password updated. Sign in with the new one.");
    router.push("/login");
  }

  return (
    <AuthShell title="Choose a new password"
      hint={token ? "Set a password of at least 6 characters." : "Enter the 6-digit code from your email, then your new password."}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <FormError message={error} />
        {!token && !known && <TextField id="email" required error={errors.email} label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />}
        {!token && <CodeInput error={errors.code} value={code} disabled={busy} onChange={setCode} />}
        <TextField id="password" required error={errors.password} label="New password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <TextField id="confirm" required error={errors.confirm} label="Confirm password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        <RequiredNote />
        <SubmitButton busy={busy}>Save password</SubmitButton>
      </form>
      <p className="text-center"><Link className="link" href="/login">Back to sign in</Link></p>
    </AuthShell>
  );
}
