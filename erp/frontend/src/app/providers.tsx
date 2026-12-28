"use client";
import { QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Toaster } from "sonner";
import { ConfirmHost } from "@/components/confirm";
import { makeQueryClient } from "@/lib/query-client";

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(makeQueryClient);
  return (
    <QueryClientProvider client={client}>
      {/* Made inert while a dialog is open. Dialogs and toasts render outside it. */}
      <div id="app-root">{children}</div>
      <ConfirmHost />
      <Toaster richColors position="bottom-right" />
    </QueryClientProvider>
  );
}
