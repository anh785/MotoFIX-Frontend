import { useParams } from 'react-router-dom';
import { normalizeApiError } from '@/api/errorHandler';
import { Card, ErrorState, Skeleton } from '@/components/ui';
import { useRealtimeNotifications } from '@/features/notifications/hooks/useRealtimeNotifications';
import { FlowLayout } from '@/layouts/FlowLayout';
import { useBookingDetail, useBookingRealtimeSync } from '../hooks/useBookingFlow';
import { BookingSearchingPage } from './BookingSearchingPage';
import { CustomerBookingDetailPage } from './CustomerBookingDetailPage';

export function CustomerBookingPage() {
  const { bookingId } = useParams<{ bookingId: string }>();
  const { shouldPollFallback } = useBookingRealtimeSync(bookingId);
  const {
    data: booking,
    isLoading,
    isError,
    error,
    refetch,
  } = useBookingDetail(bookingId, shouldPollFallback);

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

  if (booking.status === 'SEARCHING') {
    return <BookingSearchingPage />;
  }

  return (
    <CustomerBookingDetailPage
      booking={booking}
      shouldPollFallback={shouldPollFallback}
      onRefetchBooking={() => void refetch()}
    />
  );
}
