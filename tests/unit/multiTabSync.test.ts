import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { queryClient } from '@/api/queryClient';
import { queryKeys } from '@/api/queryKeys';
import { initMultiTabSessionSync } from '@/features/auth/services/sessionManager';
import { useAuthStore } from '@/stores/authStore';

type Listener = (event: MessageEvent) => void;

class MockBroadcastChannel {
  static instances: MockBroadcastChannel[] = [];
  private listeners = new Set<Listener>();
  name: string;

  constructor(name: string) {
    this.name = name;
    MockBroadcastChannel.instances.push(this);
  }

  addEventListener(_type: string, cb: Listener) {
    this.listeners.add(cb);
  }

  removeEventListener(_type: string, cb: Listener) {
    this.listeners.delete(cb);
  }

  postMessage(data: unknown) {
    for (const inst of MockBroadcastChannel.instances) {
      if (inst === this || inst.name !== this.name) continue;
      for (const cb of inst.listeners) {
        cb({ data } as MessageEvent);
      }
    }
  }

  close() {
    this.listeners.clear();
  }
}

describe('multi-tab session synchronization', () => {
  const originalBC = globalThis.BroadcastChannel;

  beforeEach(() => {
    MockBroadcastChannel.instances = [];
    vi.stubGlobal('BroadcastChannel', MockBroadcastChannel);
    useAuthStore.getState().clearSession();
    queryClient.clear();
  });

  afterEach(() => {
    vi.stubGlobal('BroadcastChannel', originalBC);
  });

  it('syncs role switch and logout events from peer tabs and clears private cache', () => {
    const cleanup = initMultiTabSessionSync();

    useAuthStore.getState().setSession('cust-tok', {
      id: 'u-1',
      fullName: 'Dual User',
      email: 'dual@motofix.test',
      roles: ['CUSTOMER', 'PROVIDER'],
      currentRole: 'CUSTOMER',
      gender: null,
    });
    const cacheKey = queryKeys.auth.me('u-1', 'CUSTOMER');
    queryClient.setQueryData(cacheKey, { id: 'u-1' });

    const peer = new MockBroadcastChannel('motofix-auth-sync');
    peer.postMessage({
      type: 'SESSION_UPDATED',
      senderId: 'other-tab',
      reason: 'ROLE_SWITCH',
      accessToken: 'prov-tok',
      user: {
        id: 'u-1',
        fullName: 'Dual User',
        email: 'dual@motofix.test',
        roles: ['CUSTOMER', 'PROVIDER'],
        currentRole: 'PROVIDER',
        gender: null,
      },
      timestamp: Date.now(),
    });

    expect(useAuthStore.getState().accessToken).toBe('prov-tok');
    expect(useAuthStore.getState().user?.currentRole).toBe('PROVIDER');
    expect(queryClient.getQueryData(cacheKey)).toBeUndefined();

    peer.postMessage({
      type: 'SESSION_CLEARED',
      senderId: 'other-tab',
      reason: 'LOGOUT',
      timestamp: Date.now(),
    });

    expect(useAuthStore.getState().status).toBe('unauthenticated');
    expect(useAuthStore.getState().accessToken).toBeNull();

    cleanup();
  });
});
