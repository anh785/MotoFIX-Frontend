import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/api/queryKeys';
import { useWebSocketSubscription } from '@/hooks/useWebSocket';
import { useAuthStore } from '@/stores/authStore';
import { resolveActiveRole } from '@/utils/roles';
import { getActiveBookingApi } from '../api/bookingApi';

export function useActiveBooking() {
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useQuery({
    queryKey: queryKeys.bookings.active(user?.id, activeRole),
    queryFn: ({ signal }) => getActiveBookingApi(signal),
    enabled: status === 'authenticated' && Boolean(user?.id) && activeRole === 'CUSTOMER',
    staleTime: 15_000,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
}

/**
 * Keeps the active booking query synced with real-time STOMP updates on /topic/bookings/{bookingId}.
 */
export function useActiveBookingSync(bookingId?: string | null): void {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  const handleSyncEvent = useCallback(() => {
    void queryClient.invalidateQueries({
      queryKey: queryKeys.bookings.active(user?.id, activeRole),
    });
  }, [queryClient, user?.id, activeRole]);

  useWebSocketSubscription(
    bookingId ? `/topic/bookings/${bookingId}` : null,
    handleSyncEvent,
    Boolean(bookingId),
  );
}
