import { useEffect } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/api/queryKeys';
import { useAuthStore } from '@/stores/authStore';
import type { BookingHistoryFilter } from '@/types/booking';
import type {
  AcceptOfferRequest,
  DeclineOfferRequest,
  ProviderProfileRequest,
} from '@/types/provider';
import { resolveActiveRole } from '@/utils/roles';
import {
  acceptOfferApi,
  getAcceptedOfferDetailApi,
  getAcceptedOffersApi,
  getIncomingOfferDetailApi,
  getIncomingOffersApi,
  getMyProviderProfileApi,
  getProviderBookingsApi,
  getProviderRevenueApi,
  getProviderReviewsApi,
  getPublicProviderProfileApi,
  registerProviderProfileApi,
  rejectOfferApi,
  updateProviderActiveApi,
  updateProviderProfileApi,
} from '../api/providerApi';
import { providerLocationService } from '../services/providerLocationService';
import { broadcastProviderSync } from '../services/providerTabSync';

export function useProviderProfile(enabled = true) {
  const queryClient = useQueryClient();
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);
  const rolesKey = (user?.roles ?? []).join(',').toUpperCase();

  const query = useQuery({
    queryKey: queryKeys.provider.me(user?.id, activeRole),
    queryFn: ({ signal }) => getMyProviderProfileApi(signal),
    enabled:
      status === 'authenticated' &&
      Boolean(user?.id) &&
      (activeRole === 'CUSTOMER' || activeRole === 'PROVIDER') &&
      enabled,
    staleTime: 20_000,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchInterval: (q) => (q.state.data?.approvalStatus === 'PENDING' ? 12_000 : false),
    refetchIntervalInBackground: false,
  });

  useEffect(() => {
    if (
      activeRole === 'CUSTOMER' &&
      query.data?.approvalStatus === 'APPROVED' &&
      !rolesKey.includes('PROVIDER')
    ) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.auth.me(user?.id, activeRole) });
    }
  }, [activeRole, query.data?.approvalStatus, queryClient, rolesKey, user?.id]);

  return query;
}

export function useRegisterProviderMutation() {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useMutation({
    mutationFn: (payload: ProviderProfileRequest) => registerProviderProfileApi(payload),
    onSuccess: (profile) => {
      queryClient.setQueryData(queryKeys.provider.me(user?.id, activeRole), profile);
      if (user?.id) {
        broadcastProviderSync({
          type: 'PROFILE_UPDATED',
          userId: user.id,
          approvalStatus: profile.approvalStatus,
        });
      }
    },
  });
}

export function useUpdateProviderProfileMutation() {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useMutation({
    mutationFn: (payload: ProviderProfileRequest) => updateProviderProfileApi(payload),
    onSuccess: (profile) => {
      providerLocationService.stopTracking();
      queryClient.setQueryData(queryKeys.provider.me(user?.id, activeRole), profile);
      void queryClient.invalidateQueries({
        queryKey: queryKeys.provider.incomingOffers(user?.id, activeRole),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.provider.acceptedOffers(user?.id, activeRole),
      });
      if (user?.id) {
        broadcastProviderSync({
          type: 'PROFILE_UPDATED',
          userId: user.id,
          approvalStatus: profile.approvalStatus,
        });
      }
    },
  });
}

export function useToggleProviderActiveMutation() {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useMutation({
    mutationFn: async (nextActive: boolean) => {
      if (nextActive) {
        await providerLocationService.syncNow({ forceFresh: true, userId: user?.id });
        const updatedProfile = await updateProviderActiveApi(true);
        if (user?.id && updatedProfile.isActive) {
          providerLocationService.startTracking(user.id);
        }
        return updatedProfile;
      }

      const updatedProfile = await updateProviderActiveApi(false);
      const activeBooking = queryClient.getQueryData<{ status?: string } | null>(
        queryKeys.bookings.active(user?.id, activeRole),
      );
      const hasNonTerminalBooking = Boolean(
        activeBooking?.status &&
        activeBooking.status !== 'COMPLETED' &&
        activeBooking.status !== 'CANCELLED',
      );
      if (!hasNonTerminalBooking) {
        providerLocationService.stopTracking();
      }
      return updatedProfile;
    },
    onSuccess: (updatedProfile) => {
      queryClient.setQueryData(queryKeys.provider.me(user?.id, activeRole), updatedProfile);
      void queryClient.invalidateQueries({
        queryKey: queryKeys.provider.incomingOffers(user?.id, activeRole),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.provider.acceptedOffers(user?.id, activeRole),
      });
      if (user?.id) {
        broadcastProviderSync({
          type: 'ACTIVE_STATUS_CHANGED',
          userId: user.id,
          isActive: updatedProfile.isActive,
        });
      }
    },
  });
}

export function useIncomingOffers(enabled = true, pollingFallback = false) {
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useQuery({
    queryKey: queryKeys.provider.incomingOffers(user?.id, activeRole),
    queryFn: ({ signal }) => getIncomingOffersApi(signal),
    enabled:
      status === 'authenticated' && Boolean(user?.id) && activeRole === 'PROVIDER' && enabled,
    staleTime: 5_000,
    refetchOnMount: 'always',
    refetchInterval: pollingFallback ? 12_000 : false,
  });
}

export function useIncomingOfferDetail(
  offerId: string | undefined,
  enabled = true,
  pollingFallback = false,
) {
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useQuery({
    queryKey: queryKeys.provider.incomingOfferDetail(user?.id, activeRole, offerId),
    queryFn: ({ signal }) => getIncomingOfferDetailApi(offerId as string, signal),
    enabled:
      status === 'authenticated' &&
      Boolean(user?.id) &&
      activeRole === 'PROVIDER' &&
      Boolean(offerId) &&
      enabled,
    retry: false,
    staleTime: 5_000,
    refetchOnMount: 'always',
    refetchInterval: pollingFallback ? 12_000 : false,
  });
}

export function useAcceptedOffers(enabled = true, pollingFallback = false) {
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useQuery({
    queryKey: queryKeys.provider.acceptedOffers(user?.id, activeRole),
    queryFn: ({ signal }) => getAcceptedOffersApi(signal),
    enabled:
      status === 'authenticated' && Boolean(user?.id) && activeRole === 'PROVIDER' && enabled,
    staleTime: 8_000,
    refetchOnMount: 'always',
    refetchInterval: pollingFallback ? 15_000 : false,
  });
}

export function useAcceptedOfferDetail(
  offerId: string | undefined,
  enabled = true,
  pollingFallback = false,
) {
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useQuery({
    queryKey: queryKeys.provider.acceptedOfferDetail(user?.id, activeRole, offerId),
    queryFn: ({ signal }) => getAcceptedOfferDetailApi(offerId as string, signal),
    enabled:
      status === 'authenticated' &&
      Boolean(user?.id) &&
      activeRole === 'PROVIDER' &&
      Boolean(offerId) &&
      enabled,
    retry: false,
    staleTime: 8_000,
    refetchOnMount: 'always',
    refetchInterval: pollingFallback ? 15_000 : false,
  });
}

export function useAcceptOfferMutation(offerId: string) {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useMutation({
    mutationFn: (payload: AcceptOfferRequest) => acceptOfferApi(offerId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.provider.incomingOffers(user?.id, activeRole),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.provider.acceptedOffers(user?.id, activeRole),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.provider.incomingOfferDetail(user?.id, activeRole, offerId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.provider.acceptedOfferDetail(user?.id, activeRole, offerId),
      });
      if (user?.id) {
        broadcastProviderSync({
          type: 'OFFER_RESPONDED',
          userId: user.id,
          offerId,
          decision: 'ACCEPTED',
        });
      }
    },
  });
}

export function useRejectOfferMutation(offerId: string) {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useMutation({
    mutationFn: (payload: DeclineOfferRequest) => rejectOfferApi(offerId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.provider.incomingOffers(user?.id, activeRole),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.provider.incomingOfferDetail(user?.id, activeRole, offerId),
      });
      if (user?.id) {
        broadcastProviderSync({
          type: 'OFFER_RESPONDED',
          userId: user.id,
          offerId,
          decision: 'DECLINED',
        });
      }
    },
  });
}

export function useProviderBookingHistory(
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
    queryKey: queryKeys.bookings.providerHistory(user?.id, activeRole, filter, page, size),
    queryFn: ({ signal }) => getProviderBookingsApi({ status: apiStatus, page, size }, signal),
    enabled:
      status === 'authenticated' && Boolean(user?.id) && activeRole === 'PROVIDER' && enabled,
    staleTime: 15_000,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
}

export function useProviderRevenue(date: string, enabled = true) {
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useQuery({
    queryKey: queryKeys.provider.revenue(user?.id, activeRole, date),
    queryFn: ({ signal }) => getProviderRevenueApi(date, signal),
    enabled:
      status === 'authenticated' &&
      Boolean(user?.id) &&
      activeRole === 'PROVIDER' &&
      Boolean(date) &&
      enabled,
    staleTime: 15_000,
    placeholderData: keepPreviousData,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
}

export function usePublicProviderProfile(providerId?: string | null, enabled = true) {
  const status = useAuthStore((state) => state.status);

  return useQuery({
    queryKey: queryKeys.provider.publicProfile(providerId ?? undefined),
    queryFn: ({ signal }) => getPublicProviderProfileApi(providerId as string, signal),
    enabled: status === 'authenticated' && Boolean(providerId) && enabled,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
}

export function useProviderReviews(providerId?: string | null, enabled = true) {
  const status = useAuthStore((state) => state.status);

  return useQuery({
    queryKey: queryKeys.provider.reviews(providerId ?? undefined),
    queryFn: ({ signal }) => getProviderReviewsApi(providerId as string, signal),
    enabled: status === 'authenticated' && Boolean(providerId) && enabled,
    staleTime: 20_000,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
}
