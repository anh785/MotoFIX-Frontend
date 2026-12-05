import { create } from 'zustand';
import type { AuthUser, SwitchableRole, UserRole } from '@/types/auth';

export type AuthStatus = 'bootstrapping' | 'authenticated' | 'unauthenticated';

interface AuthState {
  status: AuthStatus;
  accessToken: string | null;
  user: AuthUser | null;
  sessionEpoch: number;
  pendingRoleRedirect: UserRole | null;
  setSession: (accessToken: string, user: AuthUser, pendingRoleRedirect?: UserRole | null) => void;
  updateRoleSession: (accessToken: string, currentRole: SwitchableRole) => void;
  updateUser: (user: AuthUser) => void;
  clearPendingRoleRedirect: () => void;
  clearSession: () => void;
  setStatus: (status: AuthStatus) => void;
}

/**
 * In-memory authentication session store.
 * Access Token is strictly kept in memory (never persisted to localStorage/sessionStorage).
 * sessionEpoch increments on every session transition so stale in-flight responses are ignored.
 */
export const useAuthStore = create<AuthState>((set) => ({
  status: 'bootstrapping',
  accessToken: null,
  user: null,
  sessionEpoch: 0,
  pendingRoleRedirect: null,

  setSession: (accessToken, user, pendingRoleRedirect = null) =>
    set((state) => ({
      status: 'authenticated',
      accessToken,
      user,
      sessionEpoch: state.sessionEpoch + 1,
      pendingRoleRedirect,
    })),

  updateRoleSession: (accessToken, currentRole) =>
    set((state) => {
      if (!state.user) return state;
      return {
        status: 'authenticated',
        accessToken,
        user: {
          ...state.user,
          currentRole,
        },
        sessionEpoch: state.sessionEpoch + 1,
        pendingRoleRedirect: currentRole,
      };
    }),

  updateUser: (user) =>
    set((state) => ({
      ...state,
      user,
    })),

  clearPendingRoleRedirect: () => set({ pendingRoleRedirect: null }),

  clearSession: () =>
    set((state) => ({
      status: 'unauthenticated',
      accessToken: null,
      user: null,
      sessionEpoch: state.sessionEpoch + 1,
      pendingRoleRedirect: null,
    })),

  setStatus: (status) => set({ status }),
}));
