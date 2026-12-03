import { useEffect, useState } from 'react';
import { wsClient, type StompMessageHandler, type WsConnectionStatus } from '@/services/wsClient';

export function useWebSocketStatus(): WsConnectionStatus {
  const [status, setStatus] = useState<WsConnectionStatus>(() => wsClient.getStatus());

  useEffect(() => {
    return wsClient.onStatusChange(setStatus);
  }, []);

  return status;
}

export function useWebSocketSubscription(
  destination: string | null | undefined,
  handler: StompMessageHandler,
  enabled = true,
): void {
  useEffect(() => {
    if (!enabled || !destination) return;
    return wsClient.subscribe(destination, handler);
  }, [destination, handler, enabled]);
}
