import { create } from 'zustand';
import type { AuthUser } from '@/types/auth';

export type AuthStatus = 'bootstrapping' | 'authenticated' | 'unauthenticated';

interface AuthState {
  status: AuthStatus;
  accessToken: string | null;
  user: AuthUser | null;
  setSession: (accessToken: string, user: AuthUser) => void;
  updateUser: (user: AuthUser) => void;
  clearSession: () => void;
  setStatus: (status: AuthStatus) => void;
}

/**
 * In-memory authentication session store.
 * Access Token is strictly kept in memory (never persisted to localStorage/sessionStorage).
 */
export const useAuthStore = create<AuthState>((set) => ({
  status: 'bootstrapping',
  accessToken: null,
  user: null,

  setSession: (accessToken, user) =>
    set({
      status: 'authenticated',
      accessToken,
      user,
    }),

  updateUser: (user) =>
    set((state) => ({
      ...state,
      user,
    })),

  clearSession: () =>
    set({
      status: 'unauthenticated',
      accessToken: null,
      user: null,
    }),

  setStatus: (status) => set({ status }),
}));
