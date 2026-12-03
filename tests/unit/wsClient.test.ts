import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/stores/authStore';

const mockActivate = vi.fn();
const mockDeactivate = vi.fn().mockResolvedValue(undefined);
const mockSubscribe = vi.fn(() => ({ unsubscribe: vi.fn() }));

vi.mock('@stomp/stompjs', () => {
  return {
    Client: vi.fn().mockImplementation((config: Record<string, unknown>) => ({
      active: false,
      connected: false,
      connectHeaders: {},
      activate: function (this: { active: boolean; connected: boolean }) {
        this.active = true;
        this.connected = true;
        mockActivate();
        const onConnect = config.onConnect as (() => void) | undefined;
        onConnect?.();
      },
      deactivate: async function (this: { active: boolean; connected: boolean }) {
        this.active = false;
        this.connected = false;
        await mockDeactivate();
      },
      subscribe: mockSubscribe,
    })),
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
});
