import axios, { type AxiosRequestConfig, type InternalAxiosRequestConfig } from 'axios';
import { toast } from 'sonner';
import { ApiError, normalizeApiError } from './errorHandler';
import { clearPrivateQueryCache } from './queryClient';
import {
  broadcastSessionCleared,
  broadcastSessionUpdated,
  getLastRemoteSyncTimestamp,
  withRefreshLock,
} from '@/features/auth/services/sessionSync';
import { useAuthStore } from '@/stores/authStore';
import type { LoginResponse } from '@/types/auth';

interface RetriableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
  _epoch?: number;
}

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';
const API_TIMEOUT_MS = Number(import.meta.env.VITE_API_TIMEOUT_MS || 15000);

const CSRF_COOKIE_PATHS = ['/auth/login', '/auth/refresh', '/auth/logout'];

function requiresCsrfHeader(url?: string): boolean {
  if (!url) return false;
  return CSRF_COOKIE_PATHS.some((path) => url.endsWith(path) || url.includes(`${path}?`));
}

function isAuthLifecycleEndpoint(url?: string): boolean {
  if (!url) return false;
  return (
    url.endsWith('/auth/login') ||
    url.endsWith('/auth/refresh') ||
    url.endsWith('/auth/logout') ||
    url.endsWith('/auth/register') ||
    url.endsWith('/auth/forgot-password') ||
    url.endsWith('/auth/reset-password-with-token')
  );
}

export const httpClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: Number.isFinite(API_TIMEOUT_MS) ? API_TIMEOUT_MS : 15000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

let inFlightRefresh: Promise<RefreshOutcome> | null = null;
let onSessionInvalidated: (() => void) | null = null;
let onTokenRefreshed: ((token: string) => void) | null = null;

export type RefreshOutcome =
  { ok: true; token: string } | { ok: false; reason: 'AUTH_INVALID' | 'TRANSIENT' | 'STALE_EPOCH' };

export function registerHttpSessionCallbacks(callbacks: {
  onSessionInvalidated?: () => void;
  onTokenRefreshed?: (token: string) => void;
}): void {
  onSessionInvalidated = callbacks.onSessionInvalidated ?? null;
  onTokenRefreshed = callbacks.onTokenRefreshed ?? null;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function executeRefreshCall(
  startEpoch: number,
  lockEnteredAt: number,
): Promise<RefreshOutcome> {
  // If another tab synced a fresh token while we waited for the Web Lock, reuse it directly
  const stateNow = useAuthStore.getState();
  if (
    getLastRemoteSyncTimestamp() > lockEnteredAt &&
    stateNow.status === 'authenticated' &&
    stateNow.accessToken
  ) {
    onTokenRefreshed?.(stateNow.accessToken);
    return { ok: true, token: stateNow.accessToken };
  }

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await httpClient.post<LoginResponse>('/auth/refresh');
      if (useAuthStore.getState().sessionEpoch !== startEpoch) {
        return { ok: false, reason: 'STALE_EPOCH' };
      }

      const { accessToken, user } = response.data;
      useAuthStore.getState().setSession(accessToken, user);
      onTokenRefreshed?.(accessToken);
      broadcastSessionUpdated('REFRESH', accessToken, user);
      return { ok: true, token: accessToken };
    } catch (error) {
      const apiError = error instanceof ApiError ? error : normalizeApiError(error);

      if (useAuthStore.getState().sessionEpoch !== startEpoch) {
        return { ok: false, reason: 'STALE_EPOCH' };
      }

      // 409 CONCURRENT means another request/tab rotated the cookie right before us
      if (apiError.status === 409 && attempt === 0) {
        await delay(250);
        const synced = useAuthStore.getState();
        if (
          getLastRemoteSyncTimestamp() > lockEnteredAt &&
          synced.status === 'authenticated' &&
          synced.accessToken
        ) {
          onTokenRefreshed?.(synced.accessToken);
          return { ok: true, token: synced.accessToken };
        }
        continue;
      }

      if (apiError.status === 401 || apiError.status === 403) {
        return { ok: false, reason: 'AUTH_INVALID' };
      }

      if (attempt === 0 && (apiError.status === 0 || apiError.status >= 500)) {
        await delay(150);
        continue;
      }

      // Network, timeout, 5xx, or unresolved 409 conflict: transient — do not nuke peer sessions
      return { ok: false, reason: 'TRANSIENT' };
    }
  }

  return { ok: false, reason: 'TRANSIENT' };
}

export async function refreshSessionDetailed(): Promise<RefreshOutcome> {
  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  const startEpoch = useAuthStore.getState().sessionEpoch;
  const lockEnteredAt = Date.now();

  inFlightRefresh = withRefreshLock(() => executeRefreshCall(startEpoch, lockEnteredAt)).finally(
    () => {
      inFlightRefresh = null;
    },
  );

  return inFlightRefresh;
}

export async function refreshSessionSingleFlight(): Promise<string | null> {
  const outcome = await refreshSessionDetailed();
  return outcome.ok ? outcome.token : null;
}

httpClient.interceptors.request.use((config: RetriableRequestConfig) => {
  const state = useAuthStore.getState();
  if (config._epoch === undefined) {
    config._epoch = state.sessionEpoch;
  }
  if (state.accessToken && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${state.accessToken}`;
  }

  if (requiresCsrfHeader(config.url)) {
    config.headers['X-MotoFix-CSRF'] = '1';
  }

  return config;
});

httpClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error?.config as RetriableRequestConfig | undefined;
    const status = error?.response?.status as number | undefined;

    if (
      status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !isAuthLifecycleEndpoint(originalRequest.url)
    ) {
      // If session changed (logout, account switch, or role switch) while this request was in flight, ignore it
      const currentState = useAuthStore.getState();
      if (
        originalRequest._epoch !== undefined &&
        originalRequest._epoch !== currentState.sessionEpoch
      ) {
        if (currentState.status === 'authenticated' && currentState.accessToken) {
          originalRequest._retry = true;
          originalRequest._epoch = currentState.sessionEpoch;
          originalRequest.headers.Authorization = `Bearer ${currentState.accessToken}`;
          return httpClient(originalRequest as AxiosRequestConfig);
        }
        return Promise.reject(normalizeApiError(error));
      }

      originalRequest._retry = true;
      const hadSession = currentState.status === 'authenticated';
      const outcome = await refreshSessionDetailed();

      if (outcome.ok) {
        originalRequest._epoch = useAuthStore.getState().sessionEpoch;
        originalRequest.headers.Authorization = `Bearer ${outcome.token}`;
        return httpClient(originalRequest as AxiosRequestConfig);
      }

      if (outcome.reason === 'STALE_EPOCH') {
        const latestState = useAuthStore.getState();
        if (latestState.status === 'authenticated' && latestState.accessToken) {
          originalRequest._epoch = latestState.sessionEpoch;
          originalRequest.headers.Authorization = `Bearer ${latestState.accessToken}`;
          return httpClient(originalRequest as AxiosRequestConfig);
        }
      }

      if (outcome.reason === 'AUTH_INVALID') {
        useAuthStore.getState().clearSession();
        clearPrivateQueryCache();
        onSessionInvalidated?.();
        broadcastSessionCleared('SESSION_REVOKED');

        if (hadSession) {
          toast.error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.', {
            id: 'session-expired',
          });
        }
      }
    }

    return Promise.reject(normalizeApiError(error));
  },
);
