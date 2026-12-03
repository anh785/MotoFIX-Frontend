import type { AuthUser } from '@/types/auth';

export type SessionUpdateReason = 'LOGIN' | 'REFRESH' | 'ROLE_SWITCH' | 'HYDRATE';
export type SessionClearReason = 'LOGOUT' | 'PASSWORD_CHANGED' | 'SESSION_REVOKED';

export type SessionSyncMessage =
  | {
      type: 'SESSION_UPDATED';
      senderId: string;
      reason: SessionUpdateReason;
      accessToken: string;
      user: AuthUser;
      timestamp: number;
    }
  | {
      type: 'SESSION_CLEARED';
      senderId: string;
      reason: SessionClearReason;
      timestamp: number;
    }
  | {
      type: 'SESSION_REQUEST';
      senderId: string;
      timestamp: number;
    };

const CHANNEL_NAME = 'motofix-auth-sync';
const REFRESH_LOCK_NAME = 'motofix-auth-refresh';

function createTabId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tab-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export const TAB_ID = createTabId();

let channel: BroadcastChannel | null = null;
let lastRemoteSyncTimestamp = 0;

function getChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') {
    return null;
  }
  if (!channel) {
    channel = new BroadcastChannel(CHANNEL_NAME);
  }
  return channel;
}

export function getLastRemoteSyncTimestamp(): number {
  return lastRemoteSyncTimestamp;
}

export function markRemoteSessionSynced(timestamp: number): void {
  if (timestamp > lastRemoteSyncTimestamp) {
    lastRemoteSyncTimestamp = timestamp;
  }
}

export function broadcastSessionUpdated(
  reason: SessionUpdateReason,
  accessToken: string,
  user: AuthUser,
): void {
  const ch = getChannel();
  if (!ch) return;
  const payload: SessionSyncMessage = {
    type: 'SESSION_UPDATED',
    senderId: TAB_ID,
    reason,
    accessToken,
    user,
    timestamp: Date.now(),
  };
  ch.postMessage(payload);
}

export function broadcastSessionCleared(reason: SessionClearReason): void {
  const ch = getChannel();
  if (!ch) return;
  const payload: SessionSyncMessage = {
    type: 'SESSION_CLEARED',
    senderId: TAB_ID,
    reason,
    timestamp: Date.now(),
  };
  ch.postMessage(payload);
}

export function requestPeerSession(): void {
  const ch = getChannel();
  if (!ch) return;
  const payload: SessionSyncMessage = {
    type: 'SESSION_REQUEST',
    senderId: TAB_ID,
    timestamp: Date.now(),
  };
  ch.postMessage(payload);
}

export function subscribeSessionSync(handler: (message: SessionSyncMessage) => void): () => void {
  const ch = getChannel();
  if (!ch) {
    return () => {};
  }

  const listener = (event: MessageEvent<SessionSyncMessage>) => {
    const data = event.data;
    if (!data || data.senderId === TAB_ID) {
      return;
    }
    if (data.type === 'SESSION_UPDATED') {
      markRemoteSessionSynced(data.timestamp);
    }
    handler(data);
  };

  ch.addEventListener('message', listener);
  return () => {
    ch.removeEventListener('message', listener);
  };
}

/**
 * Coordinates cross-tab refresh using Web Locks API when supported so multiple tabs
 * reloading or refreshing simultaneously execute refresh sequentially rather than concurrently.
 */
export async function withRefreshLock<T>(task: () => Promise<T>): Promise<T> {
  if (
    typeof navigator !== 'undefined' &&
    navigator.locks &&
    typeof navigator.locks.request === 'function'
  ) {
    return navigator.locks.request(REFRESH_LOCK_NAME, async () => task());
  }
  return task();
}
