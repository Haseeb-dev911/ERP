import { Suspense } from "react";
import { ResetPasswordForm } from "@/features/auth/components/reset-password-form";

export default function Page() {
  return <Suspense><ResetPasswordForm /></Suspense>;
}
