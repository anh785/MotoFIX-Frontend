import { lazy, Suspense } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { normalizeApiError } from '@/api/errorHandler';
import { queryKeys } from '@/api/queryKeys';
import { Card, ErrorState, Skeleton } from '@/components/ui';
import { useRealtimeNotifications } from '@/features/notifications/hooks/useRealtimeNotifications';
import { useWebSocketStatus } from '@/hooks/useWebSocket';
import { FlowLayout } from '@/layouts/FlowLayout';
import { useAuthStore } from '@/stores/authStore';
import type { ActiveBooking } from '@/types/booking';
import { resolveActiveRole } from '@/utils/roles';
import { useBookingDetail, useBookingRealtimeSync } from '../hooks/useBookingFlow';

const BookingSearchingPage = lazy(() =>
  import('./BookingSearchingPage').then((m) => ({ default: m.BookingSearchingPage })),
);
const CustomerBookingDetailPage = lazy(() =>
  import('./CustomerBookingDetailPage').then((m) => ({ default: m.CustomerBookingDetailPage })),
);

export function CustomerBookingPage() {
  const { bookingId } = useParams<{ bookingId: string }>();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);
  const wsStatus = useWebSocketStatus();

  const cachedBooking = queryClient.getQueryData<ActiveBooking>(
    queryKeys.bookings.detail(user?.id, activeRole, bookingId),
  );
  const isCachedTerminal =
    cachedBooking?.status === 'COMPLETED' || cachedBooking?.status === 'CANCELLED';

  const { shouldPollFallback } = useBookingRealtimeSync(bookingId, !isCachedTerminal);
  const pollActive =
    !isCachedTerminal &&
    (shouldPollFallback || wsStatus === 'reconnecting' || wsStatus === 'disconnected');

  const {
    data: booking,
    isLoading,
    isError,
    error,
    refetch,
  } = useBookingDetail(bookingId, pollActive);

  useRealtimeNotifications({ booking });

  if (isLoading) {
    return (
      <FlowLayout
        title="Chi tiết đơn cứu hộ"
        backTo="/customer/bookings"
        backLabel="Về Đơn của tôi"
      >
        <div style={{ maxWidth: 920, margin: '0 auto', padding: '16px 0' }}>
          <Card padding="lg">
            <Skeleton height={24} width="42%" />
            <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Skeleton height={260} width="100%" />
              <Skeleton height={44} width="100%" />
            </div>
          </Card>
        </div>
      </FlowLayout>
    );
  }

  if (isError || !booking) {
    return (
      <FlowLayout
        title="Chi tiết đơn cứu hộ"
        backTo="/customer/bookings"
        backLabel="Về Đơn của tôi"
      >
        <div style={{ maxWidth: 920, margin: '0 auto', padding: '16px 0' }}>
          <Card padding="lg">
            <ErrorState
              title="Không thể tải thông tin đơn cứu hộ"
              description={error ? normalizeApiError(error).message : 'Không tìm thấy đơn cứu hộ.'}
              onRetry={() => void refetch()}
            />
          </Card>
        </div>
      </FlowLayout>
    );
  }

  const isTerminal = booking.status === 'COMPLETED' || booking.status === 'CANCELLED';

  if (booking.status === 'SEARCHING') {
    return (
      <Suspense fallback={null}>
        <BookingSearchingPage
          booking={booking}
          shouldPollFallback={shouldPollFallback}
          onRefetchBooking={() => void refetch()}
        />
      </Suspense>
    );
  }

  return (
    <Suspense fallback={null}>
      <CustomerBookingDetailPage
        booking={booking}
        shouldPollFallback={shouldPollFallback && !isTerminal}
        onRefetchBooking={() => void refetch()}
      />
    </Suspense>
  );
}
