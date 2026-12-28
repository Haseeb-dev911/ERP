"use client";
import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { RequiredNote } from "@/components/field";
import { useErrors } from "@/lib/use-errors";
import { problem } from "@/lib/validation";
import { authService } from "../services/auth-service";
import { useAuthStore } from "../store/auth-store";
import type { Proof } from "../types";
import { AuthShell } from "./auth-shell";
import { CodeInput, FormError, SubmitButton, TextField } from "./auth-ui-primitives";

export function VerifyEmailCard() {
  const router = useRouter();
  const params = useSearchParams();
  const signedIn = useAuthStore((s) => s.signedIn);
  const client = useQueryClient();
  const token = params.get("token") ?? "";
  const known = params.get("email") ?? "";
  const [email, setEmail] = useState(known);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { errors, check, clear } = useErrors();
  const [cooldown, setCooldown] = useState(0);
  const tried = useRef(false);

  const verify = useCallback(async (proof: Proof) => {
    setBusy(true);
    setError("");
    const result = await authService.verifyEmail(proof);
    setBusy(false);
    if (!result.success) return setError(result.error!);
    client.clear();
    signedIn(result.user!);
    toast.success("Email verified.");
    router.push("/payroll");
  }, [client, router, signedIn]);

  // The emailed link verifies on its own, once.
  useEffect(() => {
    if (!token || tried.current) return;
    tried.current = true;
    void verify({ token });
  }, [token, verify]);
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown(cooldown - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const [sending, setSending] = useState(false);
  async function resend() {
    if (!check({ email: problem({ type: "email", required: true }, email) })) return;
    setSending(true);
    const result = await authService.resendVerification(email);
    setSending(false);
    if (!result.success) return setError(result.error!);
    setCooldown(30);
    setCode("");
    toast.success("If that account needs verifying, a new code is on its way.");
  }

  return (
    <AuthShell title="Verify your email" hint={known ? <>Enter the 6-digit code sent to <strong>{known}</strong>.</> : "Enter your email address and the 6-digit code."}>
      <form onSubmit={(e: FormEvent) => {
        e.preventDefault();
        if (check({ email: problem({ type: "email", required: true }, email), code: code.length !== 6 && "Enter the 6-digit code." })) void verify({ email, code });
      }} noValidate className="space-y-4">
        <FormError message={error} />
        {!known && <TextField id="email" required error={errors.email} label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />}
        <CodeInput error={errors.code} value={code} disabled={busy} onChange={(next) => { setCode(next); setError(""); clear(); if (next.length === 6 && email) void verify({ email, code: next }); }} />
        <RequiredNote />
        <SubmitButton busy={busy}>Verify email</SubmitButton>
      </form>
      <div className="flex items-center justify-between">
        <button type="button" className="btn" onClick={resend} disabled={sending || cooldown > 0}><RefreshCw size={14} />{cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}</button>
        <Link className="link" href="/login">Back to sign in</Link>
      </div>
    </AuthShell>
  );
}
