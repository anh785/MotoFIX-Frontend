const CHANNEL_NAME = 'motofix_admin_sync_v1';

export type AdminSyncAction = 'APPROVED' | 'REJECTED';

export interface AdminSyncMessage {
  type: 'PROVIDER_REVIEWED';
  providerId: string;
  action: AdminSyncAction;
  timestamp: number;
}

let channelInstance: BroadcastChannel | null = null;

function getChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') {
    return null;
  }
  if (!channelInstance) {
    channelInstance = new BroadcastChannel(CHANNEL_NAME);
  }
  return channelInstance;
}

export function broadcastAdminSync(message: Omit<AdminSyncMessage, 'timestamp'>): void {
  const ch = getChannel();
  if (!ch) return;
  try {
    ch.postMessage({
      ...message,
      timestamp: Date.now(),
    } satisfies AdminSyncMessage);
  } catch {
    // Ignore closed channel
  }
}

export function subscribeAdminSync(listener: (msg: AdminSyncMessage) => void): () => void {
  const ch = getChannel();
  if (!ch) return () => {};

  const handler = (event: MessageEvent<AdminSyncMessage>) => {
    const data = event.data;
    if (data && data.type === 'PROVIDER_REVIEWED' && typeof data.providerId === 'string') {
      listener(data);
    }
  };

  ch.addEventListener('message', handler);
  return () => {
    ch.removeEventListener('message', handler);
  };
}
