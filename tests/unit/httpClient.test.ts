import {
  AxiosError,
  AxiosHeaders,
  type AxiosAdapter,
  type InternalAxiosRequestConfig,
} from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { httpClient, registerHttpSessionCallbacks } from '@/api/httpClient';
import { useAuthStore } from '@/stores/authStore';

describe('httpClient', () => {
  const originalAdapter = httpClient.defaults.adapter;

  beforeEach(() => {
    useAuthStore.getState().clearSession();
    registerHttpSessionCallbacks({});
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

  it('retries refresh once after a transient 500 error without clearing session', async () => {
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
        if (refreshCount === 1) {
          throw new AxiosError('Internal Server Error', 'ERR_BAD_RESPONSE', config, undefined, {
            status: 500,
            statusText: 'Internal Server Error',
            headers: new AxiosHeaders(),
            config,
            data: { status: 500, message: 'JDBC connection dropped' },
          });
        }
        return {
          data: {
            accessToken: 'recovered-token',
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

    const res = await httpClient.get('/users/me');
    expect(refreshCount).toBe(2);
    expect(onTokenRefreshed).toHaveBeenCalledWith('recovered-token');
    expect(res.data).toEqual({ endpoint: '/users/me' });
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
});
