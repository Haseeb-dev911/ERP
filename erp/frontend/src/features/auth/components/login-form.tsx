"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { RequiredNote } from "@/components/field";
import { useErrors } from "@/lib/use-errors";
import { problem } from "@/lib/validation";
import { authService } from "../services/auth-service";
import { useAuthStore } from "../store/auth-store";
import { AuthShell } from "./auth-shell";
import { FormError, SubmitButton, TextField } from "./auth-ui-primitives";

/** Only same-site paths, so a crafted link cannot send the user elsewhere. */
function safeNext(next: string | null) {
  // Resolved the way the browser would, so tabs, newlines and backslashes cannot disguise another site.
  const url = new URL(next?.startsWith("/") ? next : "/", window.location.origin);
  return url.origin === window.location.origin && !url.pathname.startsWith("//") ? url.pathname + url.search + url.hash : "/";
}

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const client = useQueryClient();
  const signedIn = useAuthStore((s) => s.signedIn);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const { errors, check, show } = useErrors();
  const [error, setError] = useState<{ text: string; unverified: boolean }>();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(undefined);
    if (!check({ email: problem({ type: "email", required: true }, email), password: problem({ type: "password", required: true }, password) })) return;
    setBusy(true);
    const result = await authService.login({ email, password });
    setBusy(false);
    if (!result.success) {
      if (result.fields && Object.keys(result.fields).length) return show(result.fields);
      return setError({ text: result.error!, unverified: result.code === "EMAIL_NOT_VERIFIED" });
    }
    client.clear();
    signedIn(result.user!);
    toast.success(`Welcome back, ${result.user!.name}`);
    router.push(safeNext(params.get("next")));
  }

  return (
    <AuthShell title="Sign in" hint="Enter your email and password.">
      <form onSubmit={submit} noValidate className="space-y-4">
        {params.get("reason") === "session_expired" && <p className="card p-3 text-[13px]" style={{ color: "var(--warn)" }} role="status">Your session ended. Sign in again to continue.</p>}
        <FormError message={error?.text} />
        {error?.unverified && <Link className="btn w-full" href={`/verify-email?email=${encodeURIComponent(email)}`}>Verify your email now</Link>}
        <TextField id="email" required error={errors.email} label="Email" placeholder="Enter your email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <TextField id="password" required error={errors.password} label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)}
          extra={<Link className="link text-xs" href="/forgot-password">Forgot password?</Link>} />
        <RequiredNote />
        <SubmitButton busy={busy}>Sign in</SubmitButton>
      </form>
      <p className="muted text-center">New here? <Link className="link" href="/signup">Sign up</Link></p>
    </AuthShell>
  );
}
