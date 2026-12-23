"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { api, ApiError } from "@/lib/api";
import { AuthCard } from "./auth-form";

/** One small form that posts to an auth endpoint and then shows the server's message. */
function Post({ title, path, field, label, type, button, extra, done }: {
  title: string; path: string; field?: string; label?: string; type?: string; button: string; extra?: object; done: string;
}) {
  const { register, handleSubmit, formState } = useForm<Record<string, string>>();
  const [error, setError] = useState("");
  const [finished, setFinished] = useState(false);
  const submit = handleSubmit(async (values) => {
    setError("");
    try {
      await api(path, "POST", { ...values, ...extra });
      setFinished(true);
    } catch (e) {
      setError(e instanceof ApiError && e.errors.length ? e.errors.map((x) => x.message).join(" ") : (e as Error).message);
    }
  });
  return (
    <AuthCard title={title}>
      {finished ? <p>{done}</p> : (
        <form onSubmit={submit} noValidate className="space-y-3">
          {field && <label className="block"><span className="label">{label}</span><input className="input" type={type} {...register(field)} /></label>}
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn btn-primary w-full" disabled={formState.isSubmitting}>{button}</button>
        </form>
      )}
      <Link className="link" href="/login">Go to sign in</Link>
    </AuthCard>
  );
}

export const ForgotPassword = () => (
  <Post title="Reset your password" path="/auth/forgot-password" field="email" label="Email" type="email" button="Send reset link"
    done="If that account exists, a reset link is on its way." />
);

function useTokenParam() {
  return { token: useSearchParams().get("token") ?? "" };
}
export function VerifyEmail() {
  return <Post title="Verify your email" path="/auth/verify-email" button="Verify my email" extra={useTokenParam()} done="Your email is verified. You can sign in." />;
}
export function NewPassword({ invite }: { invite?: boolean }) {
  return (
    <Post title={invite ? "Accept your invitation" : "Choose a new password"} path={invite ? "/auth/accept-invite" : "/auth/reset-password"}
      field="password" label="New password (at least 10 characters)" type="password" button="Save password" extra={useTokenParam()}
      done="Your password is saved. You can sign in." />
  );
}
