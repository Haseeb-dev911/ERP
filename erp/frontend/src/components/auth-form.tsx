"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import { toast } from "sonner";
import { Field, type FieldDef } from "./form";

const email: FieldDef = { name: "email", label: "Email", type: "email" };
const password: FieldDef = { name: "password", label: "Password", type: "password" };

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const register_ = mode === "register";
  const router = useRouter();
  const client = useQueryClient();
  const { register, handleSubmit, setError, formState } = useForm<Record<string, string>>();
  const [failure, setFailure] = useState("");
  const [unverified, setUnverified] = useState("");
  const [sent, setSent] = useState("");
  const fields = register_ ? [{ name: "name", label: "Your name" }, email, { ...password, label: "Password (at least 10 characters)" }] : [email, password];

  const onSubmit = handleSubmit(async (values) => {
    setFailure("");
    try {
      await api(`/auth/${mode}`, "POST", values);
      if (register_) return setSent(values.email!);
      client.clear();
      router.push("/payroll");
    } catch (e) {
      const errors = e instanceof ApiError ? e.errors : [];
      errors.forEach((x) => x.field && setError(x.field, { message: x.message }));
      if (!errors.length) setFailure((e as Error).message);
      if (e instanceof ApiError && e.code === "EMAIL_NOT_VERIFIED") setUnverified(values.email!);
    }
  });

  if (sent) {
    return (
      <AuthCard title="Check your email">
        <p>We sent a verification link to <strong>{sent}</strong>. Open it, then sign in.</p>
        <Link className="link" href="/login">Go to sign in</Link>
      </AuthCard>
    );
  }

  return (
    <main className="mx-auto mt-16 max-w-sm p-4">
      <form onSubmit={onSubmit} noValidate className="card space-y-3 p-6">
        <h1 className="text-xl font-semibold">{register_ ? "Create your account" : "Sign in"}</h1>
        {fields.map((f) => <Field key={f.name} def={f} input={register(f.name)} error={formState.errors[f.name]?.message} />)}
        {failure && <p className="error" role="alert">{failure}</p>}
        {unverified && (
          <button type="button" className="link" onClick={async () => { await api("/auth/resend-verification", "POST", { email: unverified }); toast.success("Verification email sent."); }}>
            Send the verification email again
          </button>
        )}
        {!register_ && <p><Link className="link" href="/forgot-password">Forgot your password?</Link></p>}
        <button className="btn btn-primary w-full" disabled={formState.isSubmitting}>
          {formState.isSubmitting ? "Please wait…" : register_ ? "Create account" : "Sign in"}
        </button>
        <p className="muted text-center">
          {register_ ? "Already registered? " : "New here? "}
          <Link className="link" href={register_ ? "/login" : "/register"}>{register_ ? "Sign in" : "Create an account"}</Link>
        </p>
      </form>
    </main>
  );
}

export function AuthCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto mt-16 max-w-sm p-4">
      <div className="card space-y-3 p-6">
        <h1 className="text-xl font-semibold">{title}</h1>
        {children}
      </div>
    </main>
  );
}
