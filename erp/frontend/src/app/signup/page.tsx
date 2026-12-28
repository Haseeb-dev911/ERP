import { Suspense } from "react";
import { SignupForm } from "@/features/auth/components/signup-form";

export default function Page() {
  return <Suspense><SignupForm /></Suspense>;
}
