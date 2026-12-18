import { useCallback, useEffect } from 'react';
import { type IMessage } from '@stomp/stompjs';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/api/queryKeys';
import { useWebSocketStatus, useWebSocketSubscription } from '@/hooks/useWebSocket';
import { wsClient } from '@/services/wsClient';
import { useAuthStore } from '@/stores/authStore';
import {
  isProviderSelectedStatus,
  type ActiveBooking,
  type BookingHistoryFilter,
  type BookingSyncEvent,
  type CreateBookingPayload,
  type CreateQuotePayload,
  type CreateReviewPayload,
  type PaymentMethod,
} from '@/types/booking';
import { resolveActiveRole } from '@/utils/roles';
import {
  acceptQuoteApi,
  cancelBookingApi,
  completeBookingApi,
  confirmArrivedApi,
  confirmBookingPaymentApi,
  confirmEnRouteApi,
  createBookingApi,
  createBookingReviewApi,
  createInitialQuoteApi,
  getBookingByIdApi,
  getBookingOffersApi,
  getBookingQuotesApi,
  getCustomerBookingsApi,
  reviseQuoteApi,
  rollbackQuoteApi,
  selectBookingOfferApi,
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
    refetchInterval: (query) => {
      const st = query.state.data?.status;
      if (!pollingFallback || st === 'COMPLETED' || st === 'CANCELLED') return false;
      return 10_000;
    },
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

export function useBookingQuotes(bookingId?: string, enabled = true, pollingFallback = false) {
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useQuery({
    queryKey: queryKeys.bookings.quotes(user?.id, activeRole, bookingId),
    queryFn: ({ signal }) => getBookingQuotesApi(bookingId as string, signal),
    enabled:
      status === 'authenticated' &&
      Boolean(user?.id) &&
      (activeRole === 'CUSTOMER' || activeRole === 'PROVIDER') &&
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

export function useSelectOfferMutation(bookingId: string) {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useMutation({
    mutationFn: (offerId: string) => selectBookingOfferApi(bookingId, offerId),
    onSuccess: (updated: ActiveBooking) => {
      queryClient.setQueryData(queryKeys.bookings.active(user?.id, activeRole), updated);
      queryClient.setQueryData(queryKeys.bookings.detail(user?.id, activeRole, bookingId), updated);
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.offers(user?.id, activeRole, bookingId),
      });
      broadcastBookingSync('BOOKING_OFFER_SELECTED', bookingId);
    },
  });
}

export function useConfirmEnRouteMutation(bookingId: string) {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useMutation({
    mutationFn: () => confirmEnRouteApi(bookingId),
    onSuccess: (updated: ActiveBooking) => {
      queryClient.setQueryData(queryKeys.bookings.active(user?.id, activeRole), updated);
      queryClient.setQueryData(queryKeys.bookings.detail(user?.id, activeRole, bookingId), updated);
      broadcastBookingSync('BOOKING_STATUS_UPDATED', bookingId);
    },
  });
}

export function useConfirmArrivedMutation(bookingId: string) {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useMutation({
    mutationFn: () => confirmArrivedApi(bookingId),
    onSuccess: (updated: ActiveBooking) => {
      queryClient.setQueryData(queryKeys.bookings.active(user?.id, activeRole), updated);
      queryClient.setQueryData(queryKeys.bookings.detail(user?.id, activeRole, bookingId), updated);
      queryClient.removeQueries({
        queryKey: queryKeys.bookings.providerLocation(user?.id, activeRole, bookingId),
      });
      queryClient.removeQueries({
        queryKey: queryKeys.bookings.route(user?.id, activeRole, bookingId),
      });
      broadcastBookingSync('BOOKING_STATUS_UPDATED', bookingId);
    },
  });
}

export function useCompleteBookingMutation(bookingId: string) {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useMutation({
    mutationFn: () => completeBookingApi(bookingId),
    onSuccess: (updated: ActiveBooking) => {
      queryClient.setQueryData(queryKeys.bookings.active(user?.id, activeRole), updated);
      queryClient.setQueryData(queryKeys.bookings.detail(user?.id, activeRole, bookingId), updated);
      broadcastBookingSync('BOOKING_STATUS_UPDATED', bookingId);
    },
  });
}

export function useCreateInitialQuoteMutation(bookingId: string) {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useMutation({
    mutationFn: (payload: CreateQuotePayload) => createInitialQuoteApi(bookingId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.quotes(user?.id, activeRole, bookingId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.detail(user?.id, activeRole, bookingId),
      });
      broadcastBookingSync('BOOKING_QUOTE_UPDATED', bookingId);
    },
  });
}

export function useReviseQuoteMutation(bookingId: string) {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useMutation({
    mutationFn: (payload: CreateQuotePayload) => reviseQuoteApi(bookingId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.quotes(user?.id, activeRole, bookingId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.detail(user?.id, activeRole, bookingId),
      });
      broadcastBookingSync('BOOKING_QUOTE_UPDATED', bookingId);
    },
  });
}

export function useAcceptQuoteMutation(bookingId: string) {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useMutation({
    mutationFn: (quoteId: string) => acceptQuoteApi(bookingId, quoteId),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.quotes(user?.id, activeRole, bookingId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.detail(user?.id, activeRole, bookingId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.active(user?.id, activeRole),
      });
      broadcastBookingSync('BOOKING_QUOTE_UPDATED', bookingId);
    },
  });
}

export function useRollbackQuoteMutation(bookingId: string) {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useMutation({
    mutationFn: () => rollbackQuoteApi(bookingId),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.quotes(user?.id, activeRole, bookingId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.detail(user?.id, activeRole, bookingId),
      });
      broadcastBookingSync('BOOKING_QUOTE_UPDATED', bookingId);
    },
  });
}

export function useTriggerSearchRoundMutation(bookingId: string) {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useMutation({
    mutationFn: (expectedRound?: number | null) => triggerSearchRoundApi(bookingId, expectedRound),
    onSuccess: (res) => {
      const patch = (prev: ActiveBooking | null | undefined) => {
        if (!prev) return prev;
        return {
          ...prev,
          searchRound: res.searchRound ?? res.round,
          searchRadiusKm: res.searchRadiusKm ?? res.radiusKm,
          totalProviders: res.totalProviders ?? prev.totalProviders,
          lastSearchAt: res.lastSearchAt ?? prev.lastSearchAt,
          nextSearchAvailableAt: res.nextSearchAvailableAt ?? prev.nextSearchAvailableAt,
          canSearchAgain: res.canSearchAgain,
          currentRoundCandidatesCount:
            res.currentRoundCandidatesCount ?? res.candidatesCount ?? prev.currentRoundCandidatesCount,
        };
      };
      queryClient.setQueryData<ActiveBooking | null>(
        queryKeys.bookings.active(user?.id, activeRole),
        patch,
      );
      queryClient.setQueryData<ActiveBooking | undefined>(
        queryKeys.bookings.detail(user?.id, activeRole, bookingId),
        (prev) => patch(prev) ?? prev,
      );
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
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.quotes(user?.id, activeRole, bookingId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.customerHistoryRoot(user?.id, activeRole),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.providerHistoryRoot(user?.id, activeRole),
      });
      queryClient.removeQueries({
        queryKey: queryKeys.bookings.providerLocation(user?.id, activeRole, bookingId),
      });
      queryClient.removeQueries({
        queryKey: queryKeys.bookings.route(user?.id, activeRole, bookingId),
      });
      broadcastBookingSync('BOOKING_CANCELLED', bookingId);
    },
  });
}

export function useConfirmPaymentMutation(bookingId: string) {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useMutation({
    mutationFn: (method: PaymentMethod) => confirmBookingPaymentApi(bookingId, method),
    onSuccess: (updated: ActiveBooking) => {
      queryClient.setQueryData(queryKeys.bookings.detail(user?.id, activeRole, bookingId), updated);
      queryClient.setQueryData(queryKeys.bookings.active(user?.id, activeRole), null);
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.providerHistoryRoot(user?.id, activeRole),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.customerHistoryRoot(user?.id, activeRole),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.provider.revenueRoot(user?.id, activeRole),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.quotes(user?.id, activeRole, bookingId),
      });
      queryClient.removeQueries({
        queryKey: queryKeys.bookings.providerLocation(user?.id, activeRole, bookingId),
      });
      queryClient.removeQueries({
        queryKey: queryKeys.bookings.route(user?.id, activeRole, bookingId),
      });
      broadcastBookingSync('BOOKING_PAYMENT_CONFIRMED', bookingId);
    },
  });
}

export function useCreateReviewMutation(bookingId: string, providerId?: string | null) {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useMutation({
    mutationFn: (payload: CreateReviewPayload) => createBookingReviewApi(bookingId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.detail(user?.id, activeRole, bookingId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.customerHistoryRoot(user?.id, activeRole),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.provider.me(user?.id, activeRole),
      });
      if (providerId) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.provider.publicProfile(providerId),
        });
        void queryClient.invalidateQueries({
          queryKey: queryKeys.provider.reviews(providerId),
        });
      }
      broadcastBookingSync('BOOKING_REVIEWED', bookingId);
    },
  });
}

export function useCustomerBookingHistory(
  filter: BookingHistoryFilter,
  page: number,
  size = 10,
  enabled = true,
) {
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);
  const apiStatus = filter === 'ALL' ? undefined : filter;

  return useQuery({
    queryKey: queryKeys.bookings.customerHistory(user?.id, activeRole, filter, page, size),
    queryFn: ({ signal }) => getCustomerBookingsApi({ status: apiStatus, page, size }, signal),
    enabled:
      status === 'authenticated' && Boolean(user?.id) && activeRole === 'CUSTOMER' && enabled,
    staleTime: 15_000,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
}

export function usePhase08TabSync(): void {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  useEffect(() => {
    if (!user?.id || !activeRole) return;
    return subscribeBookingSync((msg) => {
      if (msg.type === 'BOOKING_PAYMENT_CONFIRMED' || msg.type === 'BOOKING_CANCELLED') {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.bookings.active(user.id, activeRole),
        });
        void queryClient.invalidateQueries({
          queryKey: queryKeys.bookings.customerHistoryRoot(user.id, activeRole),
        });
        void queryClient.invalidateQueries({
          queryKey: queryKeys.bookings.providerHistoryRoot(user.id, activeRole),
        });
        void queryClient.invalidateQueries({
          queryKey: queryKeys.provider.revenueRoot(user.id, activeRole),
        });
      }
      if (msg.type === 'BOOKING_REVIEWED') {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.bookings.customerHistoryRoot(user.id, activeRole),
        });
        void queryClient.invalidateQueries({
          queryKey: queryKeys.provider.all,
        });
      }
    });
  }, [queryClient, user?.id, activeRole]);
}

/**
 * Targeted STOMP + reconnect + BroadcastChannel synchronization for booking lifecycle.
 * Never triggers full-app invalidation on individual booking events.
 */
export function useBookingRealtimeSync(
  bookingId?: string,
  enabled = true,
): { shouldPollFallback: boolean } {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);
  const wsStatus = useWebSocketStatus();

  const invalidateBookingQueries = useCallback(
    (includeActive: boolean, includeOffers: boolean, includeQuotes = false) => {
      if (!bookingId) return;
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.detail(user?.id, activeRole, bookingId),
      });
      if (includeOffers) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.bookings.offers(user?.id, activeRole, bookingId),
        });
      }
      if (includeQuotes) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.bookings.quotes(user?.id, activeRole, bookingId),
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
        invalidateBookingQueries(true, true, true);
        return;
      }

      if (parsed?.bookingId && parsed.bookingId !== bookingId) {
        return;
      }

      switch (parsed?.eventType) {
        case 'OFFER_ACCEPTED':
        case 'OFFER_DECLINED':
        case 'OFFER_EXPIRED':
          invalidateBookingQueries(false, true, false);
          break;
        case 'SEARCH_ROUND_UPDATED':
          invalidateBookingQueries(true, false, false);
          break;
        case 'PROVIDER_SELECTED':
          invalidateBookingQueries(true, true, false);
          break;
        case 'BOOKING_STATUS_CHANGED':
          invalidateBookingQueries(true, false, true);
          if (
            parsed.status &&
            !isProviderSelectedStatus(parsed.status) &&
            parsed.status !== 'PROVIDER_EN_ROUTE'
          ) {
            queryClient.removeQueries({
              queryKey: queryKeys.bookings.providerLocation(user?.id, activeRole, bookingId),
            });
            queryClient.removeQueries({
              queryKey: queryKeys.bookings.route(user?.id, activeRole, bookingId),
            });
          }
          break;
        case 'QUOTE_NEW':
        case 'QUOTE_REVISED':
        case 'QUOTE_ACCEPTED':
        case 'QUOTE_ROLLBACK':
          invalidateBookingQueries(true, false, true);
          break;
        case 'BOOKING_COMPLETED_REPAIR':
        case 'PAYMENT_CONFIRMED':
        case 'BOOKING_CANCELLED':
          invalidateBookingQueries(true, true, true);
          if (
            parsed?.eventType === 'PAYMENT_CONFIRMED' ||
            parsed?.eventType === 'BOOKING_CANCELLED'
          ) {
            void queryClient.invalidateQueries({
              queryKey: queryKeys.bookings.customerHistoryRoot(user?.id, activeRole),
            });
            void queryClient.invalidateQueries({
              queryKey: queryKeys.bookings.providerHistoryRoot(user?.id, activeRole),
            });
            void queryClient.invalidateQueries({
              queryKey: queryKeys.provider.revenueRoot(user?.id, activeRole),
            });
          }
          queryClient.removeQueries({
            queryKey: queryKeys.bookings.providerLocation(user?.id, activeRole, bookingId),
          });
          queryClient.removeQueries({
            queryKey: queryKeys.bookings.route(user?.id, activeRole, bookingId),
          });
          break;
        default:
          invalidateBookingQueries(true, true, true);
          break;
      }
    },
    [bookingId, queryClient, user?.id, activeRole, invalidateBookingQueries],
  );

  useWebSocketSubscription(
    bookingId && enabled ? `/topic/bookings/${bookingId}` : null,
    handleMessage,
    Boolean(bookingId && enabled),
  );

  useEffect(() => {
    if (!bookingId || !enabled) return;
    return wsClient.onReconnect(() => {
      invalidateBookingQueries(true, true, true);
    });
  }, [bookingId, enabled, invalidateBookingQueries]);

  useEffect(() => {
    if (!bookingId || !enabled) return;
    return subscribeBookingSync((msg) => {
      if (msg.bookingId === bookingId || msg.type === 'BOOKING_CANCELLED') {
        invalidateBookingQueries(true, true, true);
      }
      if (msg.type === 'BOOKING_PAYMENT_CONFIRMED') {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.bookings.customerHistoryRoot(user?.id, activeRole),
        });
        void queryClient.invalidateQueries({
          queryKey: queryKeys.bookings.providerHistoryRoot(user?.id, activeRole),
        });
        void queryClient.invalidateQueries({
          queryKey: queryKeys.provider.revenueRoot(user?.id, activeRole),
        });
      }
      if (msg.type === 'BOOKING_REVIEWED') {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.bookings.customerHistoryRoot(user?.id, activeRole),
        });
        void queryClient.invalidateQueries({
          queryKey: queryKeys.provider.all,
        });
      }
    });
  }, [bookingId, enabled, invalidateBookingQueries, queryClient, user?.id, activeRole]);

  const shouldPollFallback =
    enabled && (wsStatus === 'reconnecting' || wsStatus === 'disconnected');

  return { shouldPollFallback };
}
