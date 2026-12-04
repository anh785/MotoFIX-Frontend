import { useCallback, useEffect } from 'react';
import { type IMessage } from '@stomp/stompjs';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { queryKeys } from '@/api/queryKeys';
import { useWebSocketStatus, useWebSocketSubscription } from '@/hooks/useWebSocket';
import { wsClient } from '@/services/wsClient';
import { useAuthStore } from '@/stores/authStore';
import type { ProviderOfferSyncEvent } from '@/types/provider';
import { resolveActiveRole } from '@/utils/roles';
import { providerLocationService } from '../services/providerLocationService';
import { subscribeProviderSync } from '../services/providerTabSync';

/**
 * Provider-level WebSocket, reconnect refetch & BroadcastChannel synchronizer.
 * Subscribes strictly using ProviderProfile.id on `/topic/providers/{providerId}/offers`.
 */
export function useProviderRealtimeSync(providerId?: string | null): {
  shouldPollFallback: boolean;
} {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);
  const wsStatus = useWebSocketStatus();

  const invalidateOfferLists = useCallback(
    (includeProfile = false, includeActiveBooking = false) => {
      if (!user?.id || activeRole !== 'PROVIDER') return;
      void queryClient.invalidateQueries({
        queryKey: queryKeys.provider.incomingOffers(user.id, activeRole),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.provider.acceptedOffers(user.id, activeRole),
      });
      if (includeProfile) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.provider.me(user.id, activeRole),
        });
      }
      if (includeActiveBooking) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.bookings.active(user.id, activeRole),
        });
      }
    },
    [queryClient, user?.id, activeRole],
  );

  const handleMessage = useCallback(
    (message: IMessage) => {
      if (!user?.id || activeRole !== 'PROVIDER') return;

      let parsed: ProviderOfferSyncEvent | null = null;
      try {
        parsed = JSON.parse(message.body) as ProviderOfferSyncEvent;
      } catch {
        invalidateOfferLists(true, true);
        return;
      }

      const offerId = parsed?.offerId ?? undefined;

      switch (parsed?.eventType) {
        case 'OFFER_NEW':
          invalidateOfferLists(false, false);
          toast.info('Bạn có yêu cầu cứu hộ mới gần khu vực!', {
            id: `provider-offer-new-${offerId ?? parsed.bookingId ?? 'latest'}`,
          });
          break;
        case 'OFFER_REFRESHED':
          invalidateOfferLists(false, false);
          if (offerId) {
            void queryClient.invalidateQueries({
              queryKey: queryKeys.provider.incomingOfferDetail(user.id, activeRole, offerId),
            });
          }
          break;
        case 'OFFER_ACCEPTED':
        case 'OFFER_DECLINED':
        case 'OFFER_EXPIRED':
          invalidateOfferLists(false, false);
          if (offerId) {
            void queryClient.invalidateQueries({
              queryKey: queryKeys.provider.incomingOfferDetail(user.id, activeRole, offerId),
            });
            void queryClient.invalidateQueries({
              queryKey: queryKeys.provider.acceptedOfferDetail(user.id, activeRole, offerId),
            });
          }
          break;
        case 'PROVIDER_SELECTED':
          invalidateOfferLists(true, true);
          toast.success('Khách hàng đã chọn bạn làm thợ cứu hộ!', {
            id: `provider-selected-${parsed.bookingId ?? 'latest'}`,
          });
          break;
        default:
          invalidateOfferLists(true, true);
          break;
      }
    },
    [queryClient, user?.id, activeRole, invalidateOfferLists],
  );

  useWebSocketSubscription(
    providerId && activeRole === 'PROVIDER' ? `/topic/providers/${providerId}/offers` : null,
    handleMessage,
    Boolean(providerId) && activeRole === 'PROVIDER',
  );

  useEffect(() => {
    if (!providerId || activeRole !== 'PROVIDER') return;
    return wsClient.onReconnect(() => {
      invalidateOfferLists(true, true);
    });
  }, [providerId, activeRole, invalidateOfferLists]);

  useEffect(() => {
    if (!user?.id) return;
    return subscribeProviderSync(user.id, (msg) => {
      if (msg.type === 'GPS_SYNCED') {
        providerLocationService.applyPeerGpsSync(msg);
        return;
      }
      if (msg.type === 'ACTIVE_STATUS_CHANGED') {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.provider.me(user.id, activeRole),
        });
        invalidateOfferLists(false, false);
        return;
      }
      if (msg.type === 'PROFILE_UPDATED') {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.provider.me(user.id, activeRole),
        });
        return;
      }
      if (msg.type === 'OFFER_RESPONDED') {
        invalidateOfferLists(false, false);
        void queryClient.invalidateQueries({
          queryKey: queryKeys.provider.incomingOfferDetail(user.id, activeRole, msg.offerId),
        });
        void queryClient.invalidateQueries({
          queryKey: queryKeys.provider.acceptedOfferDetail(user.id, activeRole, msg.offerId),
        });
      }
    });
  }, [queryClient, user?.id, activeRole, invalidateOfferLists]);

  const shouldPollFallback = wsStatus === 'reconnecting' || wsStatus === 'disconnected';
  return { shouldPollFallback };
}
