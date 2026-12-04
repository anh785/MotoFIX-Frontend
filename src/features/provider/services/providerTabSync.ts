import { TAB_ID } from '@/features/auth/services/sessionSync';
import type { ProviderApprovalStatus } from '@/types/provider';

export type ProviderTabSyncMessage =
  | {
      type: 'ACTIVE_STATUS_CHANGED';
      senderId: string;
      userId: string;
      isActive: boolean;
      timestamp: number;
    }
  | {
      type: 'PROFILE_UPDATED';
      senderId: string;
      userId: string;
      approvalStatus: ProviderApprovalStatus;
      timestamp: number;
    }
  | {
      type: 'OFFER_RESPONDED';
      senderId: string;
      userId: string;
      offerId: string;
      decision: 'ACCEPTED' | 'DECLINED';
      timestamp: number;
    }
  | {
      type: 'GPS_SYNCED';
      senderId: string;
      userId: string;
      recordedAtMs: number;
      syncedAtMs: number;
      accuracyM: number;
      stale: boolean;
      timestamp: number;
    };

const CHANNEL_NAME = 'motofix-provider-sync';
let channel: BroadcastChannel | null = null;

function getChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') {
    return null;
  }
  if (!channel) {
    channel = new BroadcastChannel(CHANNEL_NAME);
  }
  return channel;
}

type ProviderBroadcastPayload =
  | { type: 'ACTIVE_STATUS_CHANGED'; userId: string; isActive: boolean }
  | { type: 'PROFILE_UPDATED'; userId: string; approvalStatus: ProviderApprovalStatus }
  | { type: 'OFFER_RESPONDED'; userId: string; offerId: string; decision: 'ACCEPTED' | 'DECLINED' }
  | {
      type: 'GPS_SYNCED';
      userId: string;
      recordedAtMs: number;
      syncedAtMs: number;
      accuracyM: number;
      stale: boolean;
    };

export function broadcastProviderSync(payload: ProviderBroadcastPayload): void {
  const ch = getChannel();
  if (!ch || !payload.userId) return;
  ch.postMessage({
    ...payload,
    senderId: TAB_ID,
    timestamp: Date.now(),
  } satisfies ProviderTabSyncMessage);
}

export function subscribeProviderSync(
  userId: string | undefined,
  handler: (msg: ProviderTabSyncMessage) => void,
): () => void {
  const ch = getChannel();
  if (!ch || !userId) {
    return () => {};
  }

  const listener = (event: MessageEvent<ProviderTabSyncMessage>) => {
    const data = event.data;
    if (!data || data.senderId === TAB_ID || data.userId !== userId) {
      return;
    }
    handler(data);
  };

  ch.addEventListener('message', listener);
  return () => {
    ch.removeEventListener('message', listener);
  };
}
