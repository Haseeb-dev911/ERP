"use client";
import { useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { setOnSessionExpired } from "@/lib/api";
import { useAuthStore } from "../store/auth-store";

/** Sends signed-out visitors to sign in. Only for looks: the server checks every request. */
export function AuthGuard({ children }: { children: ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const client = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const hasHydrated = useAuthStore((s) => s.hasHydrated);
  const bootstrapSession = useAuthStore((s) => s.bootstrapSession);
  const clear = useAuthStore((s) => s.clear);

  useEffect(() => {
    setOnSessionExpired(() => {
      client.clear();
      clear();
      router.replace(`/login?reason=session_expired&next=${encodeURIComponent(window.location.pathname)}`);
    });
  }, [client, clear, router]);
  useEffect(() => {
    if (!hasHydrated) void bootstrapSession();
  }, [hasHydrated, bootstrapSession]);
  useEffect(() => {
    if (hasHydrated && !user) router.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [hasHydrated, user, path, router]);

  if (!user) return <div className="mx-auto max-w-3xl space-y-3 p-8"><div className="skeleton h-8 w-48" /><div className="skeleton h-40" /></div>;
  return children;
}
