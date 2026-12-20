import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/api/queryKeys';
import { useAuthStore } from '@/stores/authStore';
import { hasAdminRole } from '@/utils/roles';
import {
  getAdminBookingDetailApi,
  getAdminBookingsApi,
  getAdminDashboardApi,
  getAdminUserDetailApi,
  getAdminUsersApi,
  updateAdminUserStatusApi,
} from '../api/adminApi';

export function useAdminDashboard(days: number) {
  const user = useAuthStore((s) => s.user);
  const status = useAuthStore((s) => s.status);
  return useQuery({
    queryKey: queryKeys.admin.dashboard(user?.id, days),
    queryFn: ({ signal }) => getAdminDashboardApi(days, signal),
    enabled: status === 'authenticated' && Boolean(user?.id) && hasAdminRole(user),
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    placeholderData: keepPreviousData,
  });
}

export function useAdminBookings(params: {
  q: string;
  status: string;
  from: string;
  to: string;
  page: number;
  size: number;
}) {
  const user = useAuthStore((s) => s.user);
  const status = useAuthStore((s) => s.status);
  return useQuery({
    queryKey: queryKeys.admin.bookings(user?.id, params),
    queryFn: ({ signal }) => getAdminBookingsApi(params, signal),
    enabled: status === 'authenticated' && Boolean(user?.id) && hasAdminRole(user),
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    placeholderData: keepPreviousData,
  });
}

export function useAdminBookingDetail(bookingId: string | null) {
  const user = useAuthStore((s) => s.user);
  const status = useAuthStore((s) => s.status);
  return useQuery({
    queryKey: queryKeys.admin.bookingDetail(user?.id, bookingId ?? undefined),
    queryFn: ({ signal }) => getAdminBookingDetailApi(bookingId!, signal),
    enabled:
      status === 'authenticated' && Boolean(user?.id) && hasAdminRole(user) && Boolean(bookingId),
    staleTime: 30_000,
  });
}

export function useAdminUsers(params: {
  q: string;
  role: string;
  status: string;
  page: number;
  size: number;
}) {
  const user = useAuthStore((s) => s.user);
  const status = useAuthStore((s) => s.status);
  return useQuery({
    queryKey: queryKeys.admin.users(user?.id, params),
    queryFn: ({ signal }) => getAdminUsersApi(params, signal),
    enabled: status === 'authenticated' && Boolean(user?.id) && hasAdminRole(user),
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    placeholderData: keepPreviousData,
  });
}

export function useAdminUserDetail(targetUserId: string | null) {
  const user = useAuthStore((s) => s.user);
  const status = useAuthStore((s) => s.status);
  return useQuery({
    queryKey: queryKeys.admin.userDetail(user?.id, targetUserId ?? undefined),
    queryFn: ({ signal }) => getAdminUserDetailApi(targetUserId!, signal),
    enabled:
      status === 'authenticated' &&
      Boolean(user?.id) &&
      hasAdminRole(user) &&
      Boolean(targetUserId),
    staleTime: 15_000,
  });
}

export function useUpdateAdminUserStatusMutation() {
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, status }: { userId: string; status: 'active' | 'locked' }) =>
      updateAdminUserStatusApi(userId, status),
    retry: false,
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.admin.usersRoot(user?.id) });
      queryClient.setQueryData(queryKeys.admin.userDetail(user?.id, updated.id), updated);
      void queryClient.invalidateQueries({ queryKey: queryKeys.admin.dashboard(user?.id, 14) });
    },
  });
}
