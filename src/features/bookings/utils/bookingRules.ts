import { parseBackendDateTime } from '@/features/provider/utils/offerFormat';
import { isValidCoordinate } from '@/services/mapboxGeocoding';
import type { UserRole } from '@/types/auth';
import {
  isProviderSelectedStatus,
  type ActiveBooking,
  type BookingProviderLocationResponse,
  type QuoteResponse,
} from '@/types/booking';

export function findPendingQuote(quotes: readonly QuoteResponse[]): QuoteResponse | null {
  return quotes.find((q) => q.status === 'PENDING') ?? null;
}

export function findAcceptedQuote(quotes: readonly QuoteResponse[]): QuoteResponse | null {
  return quotes.find((q) => q.status === 'ACCEPTED') ?? null;
}

export function canCustomerCancelBooking(
  booking: Pick<ActiveBooking, 'status'> | null | undefined,
  quotes: readonly QuoteResponse[],
): boolean {
  if (!booking) return false;
  if (
    booking.status === 'CANCELLED' ||
    booking.status === 'WAITING_PAYMENT' ||
    booking.status === 'COMPLETED'
  ) {
    return false;
  }
  if (booking.status === 'IN_PROGRESS') {
    return quotes.some((q) => q.status === 'PENDING');
  }
  return true;
}

export function canProviderCancelBooking(
  booking: Pick<ActiveBooking, 'status'> | null | undefined,
): boolean {
  if (!booking) return false;
  return (
    booking.status !== 'CANCELLED' &&
    booking.status !== 'WAITING_PAYMENT' &&
    booking.status !== 'COMPLETED'
  );
}

export function canProviderCompleteBooking(
  booking: Pick<ActiveBooking, 'status'> | null | undefined,
  quotes: readonly QuoteResponse[],
): boolean {
  if (!booking || booking.status !== 'IN_PROGRESS') return false;
  const acceptedCount = quotes.filter((q) => q.status === 'ACCEPTED').length;
  const hasPending = quotes.some((q) => q.status === 'PENDING');
  return acceptedCount === 1 && !hasPending;
}

export function canProviderRollbackQuote(
  booking: Pick<ActiveBooking, 'status'> | null | undefined,
  quotes: readonly QuoteResponse[],
): boolean {
  if (!booking || booking.status !== 'IN_PROGRESS') return false;
  const pendingCount = quotes.filter((q) => q.status === 'PENDING').length;
  const acceptedCount = quotes.filter((q) => q.status === 'ACCEPTED').length;
  return pendingCount === 1 && acceptedCount === 1;
}

export function canTrackProviderLocation(
  booking: Pick<ActiveBooking, 'status'> | null | undefined,
): boolean {
  return booking?.status === 'PROVIDER_EN_ROUTE';
}

export function canViewBookingRoute(
  booking: Pick<ActiveBooking, 'status'> | null | undefined,
  role: UserRole | null,
): boolean {
  if (!booking) return false;
  if (role === 'PROVIDER') {
    return isProviderSelectedStatus(booking.status) || booking.status === 'PROVIDER_EN_ROUTE';
  }
  if (role === 'CUSTOMER') {
    return booking.status === 'PROVIDER_EN_ROUTE';
  }
  return false;
}

/**
 * Prevents older delayed WebSocket or HTTP GPS packets from overwriting a newer sample.
 */
export function isNewerLocationSample(
  incoming: BookingProviderLocationResponse,
  current: BookingProviderLocationResponse | null | undefined,
): boolean {
  if (!isValidCoordinate(incoming.latitude, incoming.longitude)) {
    return false;
  }
  if (!current) return true;

  const nextRecorded = parseBackendDateTime(incoming.recordedAt);
  const currRecorded = parseBackendDateTime(current.recordedAt);
  if (nextRecorded != null && currRecorded != null && nextRecorded !== currRecorded) {
    return nextRecorded > currRecorded;
  }

  const nextUpdated = parseBackendDateTime(incoming.updatedAt);
  const currUpdated = parseBackendDateTime(current.updatedAt);
  if (nextUpdated != null && currUpdated != null && nextUpdated !== currUpdated) {
    return nextUpdated > currUpdated;
  }

  return true;
}

export function canReadBookingChat(
  booking: Pick<ActiveBooking, 'status'> | null | undefined,
): boolean {
  if (!booking) return false;
  return booking.status !== 'SEARCHING';
}

export function canSendBookingChat(
  booking: Pick<ActiveBooking, 'status'> | null | undefined,
): boolean {
  if (!canReadBookingChat(booking)) return false;
  return booking?.status !== 'COMPLETED' && booking?.status !== 'CANCELLED';
}

export function isBookingChatReadOnly(
  booking: Pick<ActiveBooking, 'status'> | null | undefined,
): boolean {
  if (!booking) return false;
  return booking.status === 'COMPLETED' || booking.status === 'CANCELLED';
}
