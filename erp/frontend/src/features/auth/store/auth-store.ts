"use client";
import { create } from "zustand";
import { authService } from "../services/auth-service";
import type { User } from "../types";

interface AuthState {
  user: User | null;
  hasHydrated: boolean;
  bootstrapSession: () => Promise<void>;
  /** After any action that signs the user in. */
  signedIn: (user: User) => void;
  clear: () => void;
}

export const useAuthStore = create<AuthState>()((set) => ({
  user: null,
  hasHydrated: false,
  bootstrapSession: async () => {
    const user = await authService.getMe();
    set({ user, hasHydrated: true });
  },
  signedIn: (user) => set({ user, hasHydrated: true }),
  clear: () => set({ user: null, hasHydrated: true }),
}));
