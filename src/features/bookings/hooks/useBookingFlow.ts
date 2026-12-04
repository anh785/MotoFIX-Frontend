import { useCallback, useEffect } from 'react';
import { type IMessage } from '@stomp/stompjs';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/api/queryKeys';
import { useWebSocketStatus, useWebSocketSubscription } from '@/hooks/useWebSocket';
import { wsClient } from '@/services/wsClient';
import { useAuthStore } from '@/stores/authStore';
import type { ActiveBooking, BookingSyncEvent, CreateBookingPayload } from '@/types/booking';
import { resolveActiveRole } from '@/utils/roles';
import {
  cancelBookingApi,
  createBookingApi,
  getBookingByIdApi,
  getBookingOffersApi,
  triggerSearchRoundApi,
} from '../api/bookingApi';
import { broadcastBookingSync, subscribeBookingSync } from '../services/bookingTabSync';

export function useBookingDetail(bookingId?: string, pollingFallback = false) {
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useQuery({
    queryKey: queryKeys.bookings.detail(user?.id, activeRole, bookingId),
    queryFn: ({ signal }) => getBookingByIdApi(bookingId as string, signal),
    enabled: status === 'authenticated' && Boolean(user?.id) && Boolean(bookingId),
    staleTime: 10_000,
    refetchOnMount: 'always',
    refetchInterval: pollingFallback ? 10_000 : false,
  });
}

export function useBookingOffers(bookingId?: string, enabled = true, pollingFallback = false) {
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useQuery({
    queryKey: queryKeys.bookings.offers(user?.id, activeRole, bookingId),
    queryFn: ({ signal }) => getBookingOffersApi(bookingId as string, signal),
    enabled:
      status === 'authenticated' &&
      Boolean(user?.id) &&
      activeRole === 'CUSTOMER' &&
      Boolean(bookingId) &&
      enabled,
    staleTime: 5_000,
    refetchOnMount: 'always',
    refetchInterval: pollingFallback ? 10_000 : false,
  });
}

export function useCreateBookingMutation() {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useMutation({
    mutationFn: (payload: CreateBookingPayload) => createBookingApi(payload),
    onSuccess: (created: ActiveBooking) => {
      queryClient.setQueryData(queryKeys.bookings.active(user?.id, activeRole), created);
      queryClient.setQueryData(
        queryKeys.bookings.detail(user?.id, activeRole, created.id),
        created,
      );
      broadcastBookingSync('BOOKING_CREATED', created.id);
    },
  });
}

export function useTriggerSearchRoundMutation(bookingId: string) {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useMutation({
    mutationFn: (expectedRound?: number | null) => triggerSearchRoundApi(bookingId, expectedRound),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.detail(user?.id, activeRole, bookingId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.active(user?.id, activeRole),
      });
      broadcastBookingSync('BOOKING_SEARCH_UPDATED', bookingId);
    },
  });
}

export function useCancelBookingMutation(bookingId: string) {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useMutation({
    mutationFn: (reason?: string) => cancelBookingApi(bookingId, reason),
    onSuccess: (cancelled) => {
      queryClient.setQueryData(queryKeys.bookings.active(user?.id, activeRole), null);
      queryClient.setQueryData(
        queryKeys.bookings.detail(user?.id, activeRole, bookingId),
        cancelled,
      );
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.offers(user?.id, activeRole, bookingId),
      });
      broadcastBookingSync('BOOKING_CANCELLED', bookingId);
    },
  });
}

/**
 * Targeted STOMP + reconnect + BroadcastChannel synchronization for BookingSearchingPage.
 * Never triggers full-app invalidation on individual booking events.
 */
export function useBookingRealtimeSync(bookingId?: string): { shouldPollFallback: boolean } {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);
  const wsStatus = useWebSocketStatus();

  const invalidateBookingQueries = useCallback(
    (includeActive: boolean, includeOffers: boolean) => {
      if (!bookingId) return;
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.detail(user?.id, activeRole, bookingId),
      });
      if (includeOffers) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.bookings.offers(user?.id, activeRole, bookingId),
        });
      }
      if (includeActive) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.bookings.active(user?.id, activeRole),
        });
      }
    },
    [queryClient, user?.id, activeRole, bookingId],
  );

  const handleMessage = useCallback(
    (message: IMessage) => {
      if (!bookingId) return;
      let parsed: BookingSyncEvent | null = null;
      try {
        parsed = JSON.parse(message.body) as BookingSyncEvent;
      } catch {
        invalidateBookingQueries(true, true);
        return;
      }

      if (parsed?.bookingId && parsed.bookingId !== bookingId) {
        return;
      }

      switch (parsed?.eventType) {
        case 'OFFER_ACCEPTED':
        case 'OFFER_DECLINED':
        case 'OFFER_EXPIRED':
          invalidateBookingQueries(false, true);
          break;
        case 'SEARCH_ROUND_UPDATED':
          invalidateBookingQueries(true, false);
          break;
        case 'PROVIDER_SELECTED':
        case 'BOOKING_STATUS_CHANGED':
        case 'BOOKING_CANCELLED':
          invalidateBookingQueries(true, true);
          break;
        default:
          invalidateBookingQueries(true, true);
          break;
      }
    },
    [bookingId, invalidateBookingQueries],
  );

  useWebSocketSubscription(
    bookingId ? `/topic/bookings/${bookingId}` : null,
    handleMessage,
    Boolean(bookingId),
  );

  useEffect(() => {
    if (!bookingId) return;
    return wsClient.onReconnect(() => {
      invalidateBookingQueries(true, true);
    });
  }, [bookingId, invalidateBookingQueries]);

  useEffect(() => {
    if (!bookingId) return;
    return subscribeBookingSync((msg) => {
      if (msg.bookingId === bookingId || msg.type === 'BOOKING_CANCELLED') {
        invalidateBookingQueries(true, true);
      }
    });
  }, [bookingId, invalidateBookingQueries]);

  const shouldPollFallback = wsStatus === 'reconnecting' || wsStatus === 'disconnected';

  return { shouldPollFallback };
}
