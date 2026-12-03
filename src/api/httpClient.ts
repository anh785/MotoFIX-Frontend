import axios, { type AxiosRequestConfig, type InternalAxiosRequestConfig } from 'axios';
import { toast } from 'sonner';
import { normalizeApiError } from './errorHandler';
import { clearPrivateQueryCache } from './queryClient';
import { useAuthStore } from '@/stores/authStore';
import type { LoginResponse } from '@/types/auth';

interface RetriableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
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
    url.endsWith('/auth/login') || url.endsWith('/auth/refresh') || url.endsWith('/auth/logout')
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

let inFlightRefresh: Promise<string | null> | null = null;
let onSessionInvalidated: (() => void) | null = null;
let onTokenRefreshed: ((token: string) => void) | null = null;

export function registerHttpSessionCallbacks(callbacks: {
  onSessionInvalidated?: () => void;
  onTokenRefreshed?: (token: string) => void;
}): void {
  onSessionInvalidated = callbacks.onSessionInvalidated ?? null;
  onTokenRefreshed = callbacks.onTokenRefreshed ?? null;
}

export async function refreshSessionSingleFlight(): Promise<string | null> {
  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  inFlightRefresh = (async () => {
    try {
      const response = await httpClient.post<LoginResponse>('/auth/refresh');
      const { accessToken, user } = response.data;
      useAuthStore.getState().setSession(accessToken, user);
      onTokenRefreshed?.(accessToken);
      return accessToken;
    } catch {
      return null;
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

httpClient.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken;
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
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
      originalRequest._retry = true;
      const hadSession = useAuthStore.getState().status === 'authenticated';
      const newToken = await refreshSessionSingleFlight();

      if (newToken) {
        originalRequest.headers.Authorization = `Bearer ${newToken}`;
        return httpClient(originalRequest as AxiosRequestConfig);
      }

      useAuthStore.getState().clearSession();
      clearPrivateQueryCache();
      onSessionInvalidated?.();

      if (hadSession) {
        toast.error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.', {
          id: 'session-expired',
        });
      }
    }

    return Promise.reject(normalizeApiError(error));
  },
);
