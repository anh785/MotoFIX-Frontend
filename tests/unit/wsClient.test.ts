import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/stores/authStore';

const mockActivate = vi.fn();
const mockDeactivate = vi.fn().mockResolvedValue(undefined);
const mockSubscribe = vi.fn(() => ({ unsubscribe: vi.fn() }));
let lastClientConfig: Record<string, unknown> | null = null;
let lastClientInstance: Record<string, unknown> | null = null;

vi.mock('@stomp/stompjs', () => {
  return {
    Client: vi.fn().mockImplementation((config: Record<string, unknown>) => {
      lastClientConfig = config;
      const instance: Record<string, unknown> = {
        active: false,
        connected: false,
        connectHeaders: {},
        reconnectDelay: config.reconnectDelay,
        activate: function (this: { active: boolean; connected: boolean }) {
          this.active = true;
          this.connected = true;
          mockActivate();
          const onConnect = config.onConnect as (() => void) | undefined;
          onConnect?.();
        },
        deactivate: async function (
          this: { active: boolean; connected: boolean },
          options?: { force?: boolean },
        ) {
          this.active = false;
          this.connected = false;
          await mockDeactivate(options);
        },
        subscribe: mockSubscribe,
      };
      lastClientInstance = instance;
      return instance;
    }),
  };
});

describe('wsClient', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.getState().clearSession();
  });

  afterEach(async () => {
    const { wsClient } = await import('@/services/wsClient');
    await wsClient.disconnect();
  });

  it('does not connect without accessToken and creates only one connection per tab', async () => {
    const { wsClient } = await import('@/services/wsClient');

    wsClient.connect();
    expect(mockActivate).not.toHaveBeenCalled();

    useAuthStore.getState().setSession('jwt-abc', {
      id: 'u-1',
      fullName: 'User',
      email: 'u@motofix.vn',
      roles: ['CUSTOMER'],
      currentRole: 'CUSTOMER',
      gender: null,
    });

    wsClient.connect();
    wsClient.connect();
    expect(mockActivate).toHaveBeenCalledTimes(1);
    expect(wsClient.getStatus()).toBe('connected');
  });

  it('deduplicates STOMP subscriptions per destination and cleans up on disconnect', async () => {
    const { wsClient } = await import('@/services/wsClient');
    useAuthStore.getState().setSession('jwt-abc', {
      id: 'u-1',
      fullName: 'User',
      email: 'u@motofix.vn',
      roles: ['CUSTOMER'],
      currentRole: 'CUSTOMER',
      gender: null,
    });

    wsClient.connect();

    const unsub1 = wsClient.subscribe('/topic/customers/u-1', () => {});
    const unsub2 = wsClient.subscribe('/topic/customers/u-1', () => {});

    expect(mockSubscribe).toHaveBeenCalledTimes(1);
    expect(wsClient.getActiveDestinationCount()).toBe(1);

    unsub1();
    expect(wsClient.getActiveDestinationCount()).toBe(1);

    unsub2();
    expect(wsClient.getActiveDestinationCount()).toBe(0);

    await wsClient.disconnect();
    expect(mockDeactivate).toHaveBeenCalledTimes(1);
    expect(wsClient.getStatus()).toBe('disconnected');
  });

  it('reconnectWithNewToken drops old subscriptions and connects with the updated token', async () => {
    const { wsClient } = await import('@/services/wsClient');
    useAuthStore.getState().setSession('jwt-customer', {
      id: 'u-1',
      fullName: 'User',
      email: 'u@motofix.vn',
      roles: ['CUSTOMER', 'PROVIDER'],
      currentRole: 'CUSTOMER',
      gender: null,
    });

    wsClient.connect();
    wsClient.subscribe('/topic/customers/u-1', () => {});
    expect(wsClient.getActiveDestinationCount()).toBe(1);

    useAuthStore.getState().updateRoleSession('jwt-provider', 'PROVIDER');
    await wsClient.reconnectWithNewToken();

    expect(mockDeactivate).toHaveBeenCalled();
    expect(mockActivate).toHaveBeenCalledTimes(2);
    expect(wsClient.getActiveDestinationCount()).toBe(0);
    expect(wsClient.getStatus()).toBe('connected');
  });

  it('applies exponential reconnect backoff on drops and recovers expired JWT via registered handler', async () => {
    const { wsClient } = await import('@/services/wsClient');
    const recoverySpy = vi.fn().mockResolvedValue('jwt-refreshed');
    wsClient.registerAuthRecovery(recoverySpy);

    useAuthStore.getState().setSession('jwt-old', {
      id: 'u-1',
      fullName: 'User',
      email: 'u@motofix.vn',
      roles: ['CUSTOMER'],
      currentRole: 'CUSTOMER',
      gender: null,
    });

    wsClient.connect();
    expect(wsClient.getCurrentReconnectDelayMs()).toBe(1000);

    const onClose = lastClientConfig?.onWebSocketClose as ((e?: unknown) => void) | undefined;
    const onStompError = lastClientConfig?.onStompError as
      ((frame: { headers: Record<string, string> }) => void) | undefined;
    const beforeConnect = lastClientConfig?.beforeConnect as (() => Promise<void>) | undefined;
    const onConnect = lastClientConfig?.onConnect as (() => void) | undefined;

    onClose?.({ code: 1006, reason: 'network drop' });
    expect(wsClient.getStatus()).toBe('reconnecting');
    expect(wsClient.getCurrentReconnectDelayMs()).toBe(2000);

    onStompError?.({ headers: { message: 'JWT expired' } });
    await beforeConnect?.();
    expect(recoverySpy).toHaveBeenCalledTimes(1);
    expect((lastClientInstance?.connectHeaders as Record<string, string>)?.Authorization).toBe(
      'Bearer jwt-refreshed',
    );

    onConnect?.();
    expect(wsClient.getCurrentReconnectDelayMs()).toBe(1000);
    expect(wsClient.getStatus()).toBe('connected');
  });

  it('proactively refreshes naturally expired JWT on network reconnect even without 1008 close', async () => {
    const { wsClient } = await import('@/services/wsClient');
    const recoverySpy = vi.fn().mockResolvedValue('jwt-fresh-after-expiry');
    wsClient.registerAuthRecovery(recoverySpy);

    const expiredExp = Math.floor(Date.now() / 1000) - 30;
    const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const payload = btoa(JSON.stringify({ sub: 'u-1', exp: expiredExp }));
    const expiredJwt = `${header}.${payload}.sig`;

    useAuthStore.getState().setSession(expiredJwt, {
      id: 'u-1',
      fullName: 'User',
      email: 'u@motofix.vn',
      roles: ['CUSTOMER'],
      currentRole: 'CUSTOMER',
      gender: null,
    });

    wsClient.connect();
    wsClient.subscribe('/topic/bookings/b-1', () => {});

    const onClose = lastClientConfig?.onWebSocketClose as ((e?: unknown) => void) | undefined;
    const beforeConnect = lastClientConfig?.beforeConnect as (() => Promise<void>) | undefined;
    const onConnect = lastClientConfig?.onConnect as (() => void) | undefined;

    onClose?.({ code: 1006, reason: '' });
    await beforeConnect?.();

    expect(recoverySpy).toHaveBeenCalledTimes(1);
    expect((lastClientInstance?.connectHeaders as Record<string, string>)?.Authorization).toBe(
      'Bearer jwt-fresh-after-expiry',
    );

    onConnect?.();
    expect(wsClient.getActiveDestinationCount()).toBe(1);
    expect(wsClient.getStatus()).toBe('connected');
  });

  it('transitions to reconnecting on browser offline event and recovers when online', async () => {
    const { wsClient } = await import('@/services/wsClient');
    useAuthStore.getState().setSession('jwt-abc', {
      id: 'u-1',
      fullName: 'User',
      email: 'u@motofix.vn',
      roles: ['CUSTOMER'],
      currentRole: 'CUSTOMER',
      gender: null,
    });

    wsClient.connect();
    expect(wsClient.getStatus()).toBe('connected');

    window.dispatchEvent(new Event('offline'));
    expect(wsClient.getStatus()).toBe('reconnecting');

    window.dispatchEvent(new Event('online'));
    await new Promise((r) => setTimeout(r, 15));
    expect(wsClient.getStatus()).toBe('connected');
  });

  it('transitions to reconnecting on initial connect failure and recovers when online after transient refresh failure', async () => {
    const { queryClient } = await import('@/api/queryClient');
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
    const { wsClient } = await import('@/services/wsClient');

    const recoverySpy = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce('jwt-recovered-online');
    wsClient.registerAuthRecovery(recoverySpy);

    const expiredExp = Math.floor(Date.now() / 1000) - 30;
    const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const payload = btoa(JSON.stringify({ sub: 'u-1', exp: expiredExp }));
    const expiredJwt = `${header}.${payload}.sig`;

    useAuthStore.getState().setSession(expiredJwt, {
      id: 'u-1',
      fullName: 'User',
      email: 'u@motofix.vn',
      roles: ['CUSTOMER'],
      currentRole: 'CUSTOMER',
      gender: null,
    });

    wsClient.connect();
    const onClose = lastClientConfig?.onWebSocketClose as ((e?: unknown) => void) | undefined;
    const beforeConnect = lastClientConfig?.beforeConnect as (() => Promise<void>) | undefined;
    const onConnect = lastClientConfig?.onConnect as (() => void) | undefined;

    // Initial handshake drop -> must immediately set 'reconnecting' so polling fallback activates
    onClose?.({ code: 1006, reason: 'network drop' });
    expect(wsClient.getStatus()).toBe('reconnecting');

    // Transient refresh failure suspends without clearing session -> online triggers recovery
    await beforeConnect?.();
    expect(wsClient.getStatus()).toBe('reconnecting');

    window.dispatchEvent(new Event('online'));
    await new Promise((r) => setTimeout(r, 20));
    await beforeConnect?.();
    onConnect?.();

    expect(wsClient.getStatus()).toBe('connected');
    // Must NEVER call global invalidateQueries() without a queryKey filter
    expect(invalidateSpy).not.toHaveBeenCalledWith();
    invalidateSpy.mockRestore();
  });

  it('bounds client.deactivate() hang and forces disconnect on timeout', async () => {
    const { wsClient } = await import('@/services/wsClient');

    useAuthStore.getState().setSession('jwt-abc', {
      id: 'u-1',
      fullName: 'User',
      email: 'u@motofix.vn',
      roles: ['CUSTOMER'],
      currentRole: 'CUSTOMER',
      gender: null,
    });

    wsClient.connect();
    expect(wsClient.getStatus()).toBe('connected');

    mockDeactivate.mockImplementationOnce(() => new Promise(() => {}));
    mockDeactivate.mockResolvedValueOnce(undefined);

    vi.useFakeTimers();
    try {
      const disconnectPromise = wsClient.disconnect();
      await vi.advanceTimersByTimeAsync(1500);
      await disconnectPromise;

      expect(mockDeactivate).toHaveBeenCalledWith({ force: true });
      expect(wsClient.getStatus()).toBe('disconnected');
    } finally {
      vi.useRealTimers();
    }
  });
});
