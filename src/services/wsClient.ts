import { Client, type IMessage, type StompSubscription } from '@stomp/stompjs';
import { queryClient } from '@/api/queryClient';
import { useAuthStore } from '@/stores/authStore';

export type WsConnectionStatus =
  'idle' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

export type StompMessageHandler = (message: IMessage) => void;

interface TopicSubscriptionEntry {
  destination: string;
  handlers: Set<StompMessageHandler>;
  stompSub: StompSubscription | null;
}

function resolveBrokerUrl(): string {
  const configured = import.meta.env.VITE_WS_URL || '/ws';
  if (configured.startsWith('ws://') || configured.startsWith('wss://')) {
    return configured;
  }
  if (configured.startsWith('http://') || configured.startsWith('https://')) {
    return configured.replace(/^http/, 'ws');
  }
  if (typeof window === 'undefined') {
    return `ws://localhost:5173${configured.startsWith('/') ? configured : `/${configured}`}`;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const path = configured.startsWith('/') ? configured : `/${configured}`;
  return `${protocol}//${window.location.host}${path}`;
}

class MotoFixWsClient {
  private client: Client | null = null;
  private status: WsConnectionStatus = 'idle';
  private statusListeners = new Set<(status: WsConnectionStatus) => void>();
  private subscriptions = new Map<string, TopicSubscriptionEntry>();
  private hasConnectedOnce = false;

  getStatus(): WsConnectionStatus {
    return this.status;
  }

  onStatusChange(listener: (status: WsConnectionStatus) => void): () => void {
    this.statusListeners.add(listener);
    listener(this.status);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  private setStatus(next: WsConnectionStatus): void {
    if (this.status === next) return;
    this.status = next;
    for (const listener of this.statusListeners) {
      listener(next);
    }
  }

  private ensureClient(): Client {
    if (this.client) {
      return this.client;
    }

    const client = new Client({
      brokerURL: resolveBrokerUrl(),
      reconnectDelay: 3000,
      heartbeatIncoming: 10000,
      heartbeatOutgoing: 10000,
      beforeConnect: async () => {
        const token = useAuthStore.getState().accessToken;
        if (!token) {
          await client.deactivate();
          this.setStatus('disconnected');
          return;
        }
        client.connectHeaders = {
          Authorization: `Bearer ${token}`,
        };
      },
      onConnect: () => {
        this.hasConnectedOnce = true;
        this.setStatus('connected');
        this.resubscribeAll();
      },
      onDisconnect: () => {
        this.clearStompHandles();
        this.setStatus('disconnected');
      },
      onWebSocketClose: () => {
        this.clearStompHandles();
        if (this.client?.active && useAuthStore.getState().accessToken) {
          this.setStatus(this.hasConnectedOnce ? 'reconnecting' : 'connecting');
        } else {
          this.setStatus('disconnected');
        }
      },
      onStompError: (frame) => {
        const msg = frame.headers['message'] || '';
        if (msg.toLowerCase().includes('expired') || msg.toLowerCase().includes('credential')) {
          this.setStatus('reconnecting');
        }
      },
    });

    this.client = client;
    return client;
  }

  connect(): void {
    const token = useAuthStore.getState().accessToken;
    if (!token) return;

    const client = this.ensureClient();
    if (client.active) {
      return;
    }

    this.hasConnectedOnce = false;
    this.setStatus('connecting');
    client.activate();
  }

  async disconnect(): Promise<void> {
    this.clearStompHandles();
    this.subscriptions.clear();
    this.hasConnectedOnce = false;

    if (this.client) {
      const current = this.client;
      this.client = null;
      await current.deactivate();
    }

    this.setStatus('disconnected');
  }

  refreshAuthIfNeeded(): void {
    if (!this.client || !this.client.active) return;
    const token = useAuthStore.getState().accessToken;
    if (!token) return;
    this.client.connectHeaders = {
      Authorization: `Bearer ${token}`,
    };
  }

  subscribe(destination: string, handler: StompMessageHandler): () => void {
    let entry = this.subscriptions.get(destination);
    if (!entry) {
      entry = {
        destination,
        handlers: new Set(),
        stompSub: null,
      };
      this.subscriptions.set(destination, entry);
    }

    entry.handlers.add(handler);

    if (this.client?.connected && !entry.stompSub) {
      this.attachStompSubscription(entry);
    }

    return () => {
      const current = this.subscriptions.get(destination);
      if (!current) return;
      current.handlers.delete(handler);
      if (current.handlers.size === 0) {
        current.stompSub?.unsubscribe();
        this.subscriptions.delete(destination);
      }
    };
  }

  /**
   * Convenience helper for Phase 02+: automatically invalidate TanStack Query keys
   * when an event arrives on a STOMP destination without duplicate subscriptions.
   */
  subscribeWithQueryInvalidation(
    destination: string,
    getQueryKeys: (payload: unknown) => ReadonlyArray<readonly unknown[]>,
  ): () => void {
    return this.subscribe(destination, (message) => {
      let parsed: unknown = message.body;
      try {
        parsed = JSON.parse(message.body);
      } catch {
        // Keep raw string payload if not JSON
      }
      const keys = getQueryKeys(parsed);
      for (const queryKey of keys) {
        void queryClient.invalidateQueries({ queryKey });
      }
    });
  }

  getActiveDestinationCount(): number {
    return this.subscriptions.size;
  }

  private attachStompSubscription(entry: TopicSubscriptionEntry): void {
    if (!this.client?.connected || entry.stompSub) return;

    entry.stompSub = this.client.subscribe(entry.destination, (message) => {
      for (const handler of entry.handlers) {
        handler(message);
      }
    });
  }

  private resubscribeAll(): void {
    for (const entry of this.subscriptions.values()) {
      entry.stompSub = null;
      this.attachStompSubscription(entry);
    }
  }

  private clearStompHandles(): void {
    for (const entry of this.subscriptions.values()) {
      entry.stompSub = null;
    }
  }
}

export const wsClient = new MotoFixWsClient();
