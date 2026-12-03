import { registerHttpSessionCallbacks, refreshSessionSingleFlight } from '@/api/httpClient';
import { clearPrivateQueryCache } from '@/api/queryClient';
import { ApiError, normalizeApiError } from '@/api/errorHandler';
import { useAuthStore } from '@/stores/authStore';
import { wsClient } from '@/services/wsClient';
import type { LoginRequest, LoginResponse } from '@/types/auth';
import { loginApi, logoutApi } from '../api/authApi';

let bootstrapPromise: Promise<boolean> | null = null;

registerHttpSessionCallbacks({
  onTokenRefreshed: () => {
    wsClient.refreshAuthIfNeeded();
  },
  onSessionInvalidated: () => {
    void wsClient.disconnect();
  },
});

/**
 * Restores session on initial load / F5 via HttpOnly refresh cookie.
 * Shared in-flight promise prevents React StrictMode double-invoke from causing
 * concurrent refresh rotation 409 conflicts on the Backend.
 */
export function bootstrapSession(): Promise<boolean> {
  if (bootstrapPromise) {
    return bootstrapPromise;
  }

  bootstrapPromise = (async () => {
    const store = useAuthStore.getState();
    if (store.accessToken && store.user) {
      store.setStatus('authenticated');
      return true;
    }

    store.setStatus('bootstrapping');
    const token = await refreshSessionSingleFlight();
    if (token) {
      return true;
    }

    useAuthStore.getState().clearSession();
    return false;
  })().finally(() => {
    bootstrapPromise = null;
  });

  return bootstrapPromise;
}

export async function performLogin(payload: LoginRequest): Promise<LoginResponse> {
  const response = await loginApi({
    email: payload.email.trim().toLowerCase(),
    password: payload.password,
  });

  clearPrivateQueryCache();
  useAuthStore.getState().setSession(response.accessToken, response.user);
  wsClient.connect();
  return response;
}

export async function performLogout(): Promise<void> {
  try {
    await logoutApi();
  } catch (error) {
    const apiError = normalizeApiError(error);
    // 409 means backend blocked logout due to active booking: preserve session and surface conflict
    if (apiError.status === 409) {
      throw apiError;
    }
    // 401 means session already expired on server; still clean up local state
    if (apiError.status !== 401 && !(apiError instanceof ApiError && apiError.status === 401)) {
      throw apiError;
    }
  }

  await wsClient.disconnect();
  clearPrivateQueryCache();
  useAuthStore.getState().clearSession();
}
