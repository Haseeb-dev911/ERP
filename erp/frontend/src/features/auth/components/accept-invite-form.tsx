"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { RequiredNote } from "@/components/field";
import { api, ApiError } from "@/lib/api";
import { serverErrors, useErrors } from "@/lib/use-errors";
import { problem } from "@/lib/validation";
import { authService } from "../services/auth-service";
import { useAuthStore } from "../store/auth-store";
import { AuthShell } from "./auth-shell";
import { FormError, SubmitButton, TextField } from "./auth-ui-primitives";

interface Invitation {
  company: string; email: string; employee: string; dashboards: string; expiresAt: string;
  needsPassword: boolean; signedIn: boolean; signedInAs: string | null;
}

/**
 * The page an invitation email opens. The token in the link is sent in the request body and is
 * what the server checks; nothing here decides who may join.
 */
export function AcceptInviteForm() {
  const router = useRouter();
  const params = useSearchParams();
  const client = useQueryClient();
  const signedIn = useAuthStore((s) => s.signedIn);
  const clear = useAuthStore((s) => s.clear);
  const companyId = params.get("company") ?? "";
  const token = params.get("token") ?? "";
  const [invitation, setInvitation] = useState<Invitation>();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { errors, check, show } = useErrors();

  const load = useCallback(async () => {
    try {
      const found = await api<Invitation>("/hr/invitations/preview", "POST", { companyId, token }, true);
      setInvitation(found);
      setName((current) => current || found.employee);
      setError("");
    } catch (e) {
      setInvitation(undefined);
      setError((e as Error).message);
    }
  }, [companyId, token]);
  useEffect(() => void load(), [load]);

  const accept = async (body: object) => {
    setBusy(true);
    setError("");
    try {
      await api("/hr/invitations/accept", "POST", { companyId, token, ...body }, true);
      return true;
    } catch (e) {
      const fields = serverErrors(e);
      if (fields.name || fields.password) show(fields);
      else setError((e as ApiError).message);
      setBusy(false);
      return false;
    }
  };

  const enter = () => {
    client.clear();
    toast.success("Invitation accepted.");
    router.push("/hr");
  };

  async function create(e: FormEvent) {
    e.preventDefault();
    const ok = check({
      name: problem({ type: "text", required: true, minLength: 2 }, name),
      password: problem({ type: "password", required: true, minLength: 6 }, password),
      confirm: problem({ type: "password", required: true, check: (v) => (v === password ? undefined : "Passwords do not match.") }, confirm),
    });
    if (!ok || !(await accept({ name, password }))) return;
    const session = await authService.login({ email: invitation!.email, password });
    if (session.success && session.user) {
      signedIn(session.user);
      return enter();
    }
    toast.success("Your password is set. Sign in to continue.");
    router.push("/login?next=/hr");
  }

  if (!invitation) {
    return (
      <AuthShell title="Invitation">
        {error ? <FormError message={error} /> : <p className="muted">Checking your invitation…</p>}
        {error && <p className="text-center"><Link className="link" href="/login">Go to sign in</Link></p>}
      </AuthShell>
    );
  }

  const hint = `${invitation.company} has invited ${invitation.email} with ${invitation.dashboards} access.`;
  const here = `/accept-invite?company=${encodeURIComponent(companyId)}&token=${encodeURIComponent(token)}`;

  return (
    <AuthShell title={`Join ${invitation.company}`} hint={hint}>
      <FormError message={error} />
      {invitation.needsPassword ? (
        <form onSubmit={create} noValidate className="space-y-4">
          {invitation.signedInAs && <p className="card p-3 text-[13px]" role="status">You are signed in as {invitation.signedInAs}. Accepting signs you in as {invitation.email} instead.</p>}
          <TextField id="name" required error={errors.name} label="Your name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
          <TextField id="password" required error={errors.password} label="Choose a password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <TextField id="confirm" required error={errors.confirm} label="Confirm password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          <RequiredNote />
          <SubmitButton busy={busy}>Set password and join</SubmitButton>
        </form>
      ) : invitation.signedIn ? (
        <form onSubmit={async (e) => { e.preventDefault(); if (await accept({})) enter(); }}>
          <SubmitButton busy={busy}>Accept invitation</SubmitButton>
        </form>
      ) : invitation.signedInAs ? (
        <div className="space-y-3">
          <p>You are signed in as {invitation.signedInAs}. This invitation is for {invitation.email}.</p>
          <button className="btn btn-primary w-full" disabled={busy} onClick={async () => {
            setBusy(true);
            await authService.logout();
            client.clear();
            clear();
            await load();
            setBusy(false);
          }}>Sign out</button>
        </div>
      ) : (
        <div className="space-y-3">
          <p>You already have an account. Sign in as {invitation.email} to accept.</p>
          <Link className="btn btn-primary w-full" href={`/login?next=${encodeURIComponent(here)}`}>Sign in to accept</Link>
        </div>
      )}
    </AuthShell>
  );
}
