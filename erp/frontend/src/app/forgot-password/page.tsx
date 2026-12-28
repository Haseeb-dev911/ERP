import { Suspense } from "react";
import { ForgotPasswordForm } from "@/features/auth/components/forgot-password-form";

export default function Page() {
  return <Suspense><ForgotPasswordForm /></Suspense>;
}
