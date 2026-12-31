"use client";
import { KeyRound, LogOut, UserRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { FormModal } from "@/components/form";
import { PAGE_SIZES, savePageSize, usePageSize } from "@/components/ui";
import { authService } from "@/features/auth/services/auth-service";
import { useAuthStore } from "@/features/auth/store/auth-store";
import type { User } from "@/features/auth/types";
import { api } from "@/lib/api";

export function AccountMenu() {
  const user = useAuthStore((s) => s.user);
  const [account, setAccount] = useState(false);
  const [password, setPassword] = useState(false);
  const [profile, setProfile] = useState(false);
  const signedIn = useAuthStore((s) => s.signedIn);
  const rows = usePageSize((s) => s.size);
  const [leaving, setLeaving] = useState(false);
  const menu = useRef<HTMLDivElement>(null);

  // Closes the account menu. A full-screen catcher would be boxed in by the header's blur.
  useEffect(() => {
    if (!account) return;
    const away = (e: MouseEvent | KeyboardEvent) =>
      (e instanceof KeyboardEvent ? e.key === "Escape" : !menu.current?.contains(e.target as Node)) && setAccount(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", away);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", away);
    };
  }, [account]);

  const signOut = async (everywhere = false) => {
    if (leaving) return;
    setLeaving(true);
    const result = await (everywhere ? authService.logoutAll() : authService.logout());
    if (!result.success) {
      setLeaving(false);
      return toast.error(result.error);
    }
    // A full page load drops every cached record, so the next person to sign in starts clean.
    window.location.assign("/login");
  };

  return (
    <>
      <div className="relative" ref={menu}>
        <button className="btn !px-2" onClick={() => setAccount(!account)} aria-expanded={account} aria-label="Account menu">
          <span className="grid size-6 place-items-center rounded-full text-[11px]" style={{ background: "var(--accent-soft)", color: "var(--accent)" }}>
            {user?.name.charAt(0).toUpperCase()}
          </span>
          <span className="hidden max-w-32 truncate sm:inline">{user?.name}</span>
        </button>
        {account && (
          <div className="card pop absolute right-0 mt-2 w-60 p-2" onClick={() => setAccount(false)}>
            <p className="muted truncate px-2 py-1 text-xs">{user?.email}</p>
            <button className="btn w-full !justify-start !border-0" onClick={() => setProfile(true)}><UserRound size={14} />My Profile</button>
            <button className="btn w-full !justify-start !border-0" onClick={() => setPassword(true)}><KeyRound size={14} />Change password</button>
            <button className="btn w-full !justify-start !border-0" disabled={leaving} onClick={() => signOut()}><LogOut size={14} />Sign out</button>
            <button className="btn btn-danger w-full !justify-start !border-0" disabled={leaving} onClick={() => signOut(true)}><LogOut size={14} />Sign out on all devices</button>
          </div>
        )}
      </div>
      {profile && user && (
        <FormModal title="My Profile" path="/auth/me" method="PATCH" noDraft onClose={() => setProfile(false)}
          defaults={{ name: user.name, email: user.email, rows: String(rows) }}
          fields={[
            { name: "name", label: "Name", required: true, minLength: 2, wide: true },
            { name: "email", label: "Sign-in email", disabled: true, wide: true },
            { name: "rows", label: "Entries per page in lists", type: "select", required: true, options: PAGE_SIZES.map((n) => ({ value: String(n), label: String(n) })) },
          ]}
          save={async (body) => {
            const { user: saved } = await api<{ user: User }>("/auth/me", "PATCH", { name: body.name });
            // Kept on this device: it only changes how lists are drawn.
            savePageSize(Number(body.rows));
            signedIn(saved);
          }} />
      )}
      {password && (
        <FormModal title="Change password" path="/auth/change-password" onClose={() => setPassword(false)} fields={[
          { name: "currentPassword", label: "Current password", type: "password", required: true, wide: true },
          { name: "newPassword", label: "New password (at least 6 characters)", type: "password", required: true, minLength: 6, wide: true },
        ]} />
      )}
    </>
  );
}
