import {
  AxiosError,
  AxiosHeaders,
  type AxiosAdapter,
  type InternalAxiosRequestConfig,
} from 'axios';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  resetErrorNotificationState,
  SERVER_WAKING_UP_MESSAGE,
  SERVER_WAKING_UP_TOAST_ID,
} from '@/api/errorHandler';
import { httpClient, registerHttpSessionCallbacks } from '@/api/httpClient';
import { useAuthStore } from '@/stores/authStore';

describe('httpClient', () => {
  const originalAdapter = httpClient.defaults.adapter;

  beforeEach(() => {
    useAuthStore.getState().clearSession();
    registerHttpSessionCallbacks({});
    resetErrorNotificationState();
  });

  afterEach(() => {
    httpClient.defaults.adapter = originalAdapter;
    vi.restoreAllMocks();
  });

  it('attaches X-MotoFix-CSRF header on cookie endpoints and Bearer token when authenticated', async () => {
    useAuthStore.getState().setSession('initial-token', {
      id: 'u-1',
      fullName: 'Test',
      email: 'test@motofix.vn',
      roles: ['CUSTOMER'],
      currentRole: 'CUSTOMER',
      gender: null,
    });

    const seen: Array<{ url?: string; csrf?: unknown; auth?: unknown }> = [];
    const mockAdapter: AxiosAdapter = async (config: InternalAxiosRequestConfig) => {
      seen.push({
        url: config.url,
        csrf: config.headers['X-MotoFix-CSRF'],
        auth: config.headers.Authorization,
      });
      return {
        data: { ok: true },
        status: 200,
        statusText: 'OK',
        headers: new AxiosHeaders(),
        config,
      };
    };

    httpClient.defaults.adapter = mockAdapter;
    await httpClient.post('/auth/login', { email: 'a@b.com', password: '123' });
    await httpClient.get('/users/me');

    expect(seen[0]).toEqual({
      url: '/auth/login',
      csrf: '1',
      auth: 'Bearer initial-token',
    });
    expect(seen[1]).toEqual({
      url: '/users/me',
      csrf: undefined,
      auth: 'Bearer initial-token',
    });
  });

  it('executes only a single refresh call for concurrent 401 responses and replays both requests', async () => {
    useAuthStore.getState().setSession('expired-token', {
      id: 'u-1',
      fullName: 'Test',
      email: 'test@motofix.vn',
      roles: ['CUSTOMER'],
      currentRole: 'CUSTOMER',
      gender: null,
    });

    let refreshCount = 0;
    const onTokenRefreshed = vi.fn();
    registerHttpSessionCallbacks({ onTokenRefreshed });

    const mockAdapter: AxiosAdapter = async (config: InternalAxiosRequestConfig) => {
      if (config.url === '/auth/refresh') {
        refreshCount += 1;
        await new Promise((resolve) => setTimeout(resolve, 25));
        return {
          data: {
            accessToken: 'fresh-token',
            tokenType: 'Bearer',
            user: {
              id: 'u-1',
              fullName: 'Test',
              email: 'test@motofix.vn',
              roles: ['CUSTOMER'],
              currentRole: 'CUSTOMER',
              gender: null,
            },
          },
          status: 200,
          statusText: 'OK',
          headers: new AxiosHeaders(),
          config,
        };
      }

      if (config.headers.Authorization === 'Bearer expired-token') {
        throw new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, undefined, {
          status: 401,
          statusText: 'Unauthorized',
          headers: new AxiosHeaders(),
          config,
          data: { status: 401, message: 'Unauthorized' },
        });
      }

      return {
        data: { endpoint: config.url },
        status: 200,
        statusText: 'OK',
        headers: new AxiosHeaders(),
        config,
      };
    };

    httpClient.defaults.adapter = mockAdapter;

    const [res1, res2] = await Promise.all([
      httpClient.get('/users/me'),
      httpClient.get('/bookings/active'),
    ]);

    expect(refreshCount).toBe(1);
    expect(onTokenRefreshed).toHaveBeenCalledWith('fresh-token');
    expect(res1.data).toEqual({ endpoint: '/users/me' });
    expect(res2.data).toEqual({ endpoint: '/bookings/active' });
  });

  it('clears session without infinite loop when refresh returns 401', async () => {
    useAuthStore.getState().setSession('expired-token', {
      id: 'u-1',
      fullName: 'Test',
      email: 'test@motofix.vn',
      roles: ['CUSTOMER'],
      currentRole: 'CUSTOMER',
      gender: null,
    });

    const onSessionInvalidated = vi.fn();
    registerHttpSessionCallbacks({ onSessionInvalidated });

    let refreshCount = 0;
    const mockAdapter: AxiosAdapter = async (config: InternalAxiosRequestConfig) => {
      if (config.url === '/auth/refresh') {
        refreshCount += 1;
      }
      throw new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, undefined, {
        status: 401,
        statusText: 'Unauthorized',
        headers: new AxiosHeaders(),
        config,
        data: { status: 401, message: 'Invalid or expired refresh token' },
      });
    };

    httpClient.defaults.adapter = mockAdapter;

    await expect(httpClient.get('/users/me')).rejects.toMatchObject({ status: 401 });
    expect(refreshCount).toBe(1);
    expect(useAuthStore.getState().status).toBe('unauthenticated');
    expect(useAuthStore.getState().accessToken).toBeNull();
    expect(onSessionInvalidated).toHaveBeenCalledTimes(1);
  });

  it('does not blindly retry /auth/refresh on transient 500 error and preserves session', async () => {
    useAuthStore.getState().setSession('expired-token', {
      id: 'u-1',
      fullName: 'Test',
      email: 'test@motofix.vn',
      roles: ['CUSTOMER'],
      currentRole: 'CUSTOMER',
      gender: null,
    });

    let refreshCount = 0;
    const onTokenRefreshed = vi.fn();
    const onSessionInvalidated = vi.fn();
    registerHttpSessionCallbacks({ onTokenRefreshed, onSessionInvalidated });

    const mockAdapter: AxiosAdapter = async (config: InternalAxiosRequestConfig) => {
      if (config.url === '/auth/refresh') {
        refreshCount += 1;
        throw new AxiosError('Internal Server Error', 'ERR_BAD_RESPONSE', config, undefined, {
          status: 500,
          statusText: 'Internal Server Error',
          headers: new AxiosHeaders(),
          config,
          data: { status: 500, message: 'JDBC connection dropped' },
        });
      }

      throw new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, undefined, {
        status: 401,
        statusText: 'Unauthorized',
        headers: new AxiosHeaders(),
        config,
        data: { status: 401, message: 'Unauthorized' },
      });
    };

    httpClient.defaults.adapter = mockAdapter;

    await expect(httpClient.get('/users/me')).rejects.toMatchObject({ status: 401 });
    expect(refreshCount).toBe(1);
    expect(onTokenRefreshed).not.toHaveBeenCalled();
    expect(onSessionInvalidated).not.toHaveBeenCalled();
    expect(useAuthStore.getState().status).toBe('authenticated');
  });

  it('does not retry /auth/refresh or clear session on network timeout (status 0)', async () => {
    useAuthStore.getState().setSession('expired-token', {
      id: 'u-1',
      fullName: 'Test',
      email: 'test@motofix.vn',
      roles: ['CUSTOMER'],
      currentRole: 'CUSTOMER',
      gender: null,
    });

    const onSessionInvalidated = vi.fn();
    registerHttpSessionCallbacks({ onSessionInvalidated });

    let refreshCount = 0;
    const mockAdapter: AxiosAdapter = async (config: InternalAxiosRequestConfig) => {
      if (config.url === '/auth/refresh') {
        refreshCount += 1;
        throw new AxiosError('timeout of 15000ms exceeded', 'ECONNABORTED', config);
      }

      throw new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, undefined, {
        status: 401,
        statusText: 'Unauthorized',
        headers: new AxiosHeaders(),
        config,
        data: { status: 401, message: 'Unauthorized' },
      });
    };

    httpClient.defaults.adapter = mockAdapter;

    await expect(httpClient.get('/users/me')).rejects.toMatchObject({ status: 401 });
    expect(refreshCount).toBe(1);
    expect(useAuthStore.getState().status).toBe('authenticated');
    expect(onSessionInvalidated).not.toHaveBeenCalled();
  });

  it('rejects stale-epoch 2xx and does not replay stale-epoch 401 across role/account switch', async () => {
    useAuthStore.getState().setSession('customer-token', {
      id: 'u-1',
      fullName: 'Dual User',
      email: 'dual@motofix.vn',
      roles: ['CUSTOMER', 'PROVIDER'],
      currentRole: 'CUSTOMER',
      gender: null,
    });

    let callCount = 0;
    const mockAdapter: AxiosAdapter = async (config: InternalAxiosRequestConfig) => {
      callCount += 1;
      // Role switches while in-flight
      useAuthStore.getState().updateRoleSession('provider-token', 'PROVIDER');
      if (config.url === '/bookings/401-in-flight') {
        throw new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, undefined, {
          status: 401,
          statusText: 'Unauthorized',
          headers: new AxiosHeaders(),
          config,
          data: { status: 401, message: 'Unauthorized' },
        });
      }
      return {
        data: { ok: true },
        status: 200,
        statusText: 'OK',
        headers: new AxiosHeaders(),
        config,
      };
    };

    httpClient.defaults.adapter = mockAdapter;

    await expect(httpClient.get('/bookings/stale-2xx')).rejects.toMatchObject({
      isCanceled: true,
    });
    expect(callCount).toBe(1);

    useAuthStore.getState().setSession('user-a-token', {
      id: 'u-a',
      fullName: 'User A',
      email: 'a@motofix.vn',
      roles: ['CUSTOMER'],
      currentRole: 'CUSTOMER',
      gender: null,
    });
    const prevCalls = callCount;
    await expect(httpClient.get('/bookings/401-in-flight')).rejects.toMatchObject({
      isCanceled: true,
    });
    // Must not retry under the new role/session
    expect(callCount).toBe(prevCalls + 1);
  });

  it('notifies Render waking up once across concurrent 503 and timeout errors without affecting 500', async () => {
    const toastErrorSpy = vi.spyOn(toast, 'error').mockImplementation(() => '');
    const mockAdapter: AxiosAdapter = async (config: InternalAxiosRequestConfig) => {
      if (config.url === '/health-timeout') {
        throw new AxiosError('timeout of 15000ms exceeded', 'ECONNABORTED', config);
      }
      if (config.url === '/health-503') {
        throw new AxiosError('Service Unavailable', 'ERR_BAD_RESPONSE', config, undefined, {
          status: 503,
          statusText: 'Service Unavailable',
          headers: new AxiosHeaders(),
          config,
          data: {},
        });
      }
      throw new AxiosError('Internal Server Error', 'ERR_BAD_RESPONSE', config, undefined, {
        status: 500,
        statusText: 'Internal Server Error',
        headers: new AxiosHeaders(),
        config,
        data: { message: 'Internal server error' },
      });
    };

    httpClient.defaults.adapter = mockAdapter;

    const results = await Promise.allSettled([
      httpClient.get('/health-503'),
      httpClient.get('/health-timeout'),
      httpClient.get('/health-500'),
    ]);

    expect(results[0].status).toBe('rejected');
    expect(results[1].status).toBe('rejected');
    expect(results[2].status).toBe('rejected');

    if (results[0].status === 'rejected') {
      expect(results[0].reason).toMatchObject({
        status: 503,
        isServerWakingUp: true,
        message: SERVER_WAKING_UP_MESSAGE,
      });
    }
    if (results[1].status === 'rejected') {
      expect(results[1].reason).toMatchObject({
        status: 0,
        isTimeout: true,
        isServerWakingUp: true,
        message: SERVER_WAKING_UP_MESSAGE,
      });
    }
    if (results[2].status === 'rejected') {
      expect(results[2].reason).toMatchObject({
        status: 500,
        isServerWakingUp: false,
        message: 'Hệ thống đang gặp sự cố. Vui lòng thử lại sau.',
      });
    }

    expect(toastErrorSpy).toHaveBeenCalledTimes(1);
    expect(toastErrorSpy).toHaveBeenCalledWith(SERVER_WAKING_UP_MESSAGE, {
      id: SERVER_WAKING_UP_TOAST_ID,
      duration: 8000,
    });
  });
});
