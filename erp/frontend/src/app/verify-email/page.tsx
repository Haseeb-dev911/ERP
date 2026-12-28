import { Suspense } from "react";
import { VerifyEmailCard } from "@/features/auth/components/verify-email-card";

export default function Page() {
  return <Suspense><VerifyEmailCard /></Suspense>;
}
