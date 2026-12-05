import { useEffect } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/api/queryKeys';
import { useAuthStore } from '@/stores/authStore';
import { resolveActiveRole } from '@/utils/roles';
import { approveProviderApi, getPendingProvidersApi, rejectProviderApi } from '../api/adminApi';
import { broadcastAdminSync, subscribeAdminSync } from '../services/adminTabSync';

export function usePendingProviders(page = 0, size = 10) {
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useQuery({
    queryKey: queryKeys.admin.pendingProviders(user?.id, page, size),
    queryFn: ({ signal }) => getPendingProvidersApi(page, size, signal),
    enabled: status === 'authenticated' && Boolean(user?.id) && activeRole === 'ADMIN',
    staleTime: 15_000,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
}

export function useApproveProviderMutation() {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);

  return useMutation({
    retry: false,
    mutationFn: (providerId: string) => approveProviderApi(providerId),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.admin.pendingProvidersRoot(user?.id),
      });
      broadcastAdminSync({
        type: 'PROVIDER_REVIEWED',
        providerId: updated.id,
        action: 'APPROVED',
      });
    },
  });
}

export function useRejectProviderMutation() {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);

  return useMutation({
    retry: false,
    mutationFn: ({ providerId, reason }: { providerId: string; reason: string }) =>
      rejectProviderApi(providerId, reason),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.admin.pendingProvidersRoot(user?.id),
      });
      broadcastAdminSync({
        type: 'PROVIDER_REVIEWED',
        providerId: updated.id,
        action: 'REJECTED',
      });
    },
  });
}

export function useAdminTabSync() {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);

  useEffect(() => {
    if (!user?.id) return;
    return subscribeAdminSync(() => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.admin.pendingProvidersRoot(user.id),
      });
    });
  }, [queryClient, user?.id]);
}
