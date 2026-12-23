import { Suspense } from "react";
import { NewPassword } from "@/components/account-forms";

export default function Page() {
  return <Suspense><NewPassword invite /></Suspense>;
}
