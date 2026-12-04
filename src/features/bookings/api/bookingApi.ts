import { httpClient } from '@/api/httpClient';
import type {
  ActiveBooking,
  BookingOfferSummary,
  CreateBookingPayload,
  SearchRoundResponse,
} from '@/types/booking';

export async function getActiveBookingApi(signal?: AbortSignal): Promise<ActiveBooking | null> {
  const response = await httpClient.get<ActiveBooking | ''>('/bookings/active', {
    signal,
    validateStatus: (status) => status === 200 || status === 204,
  });

  if (response.status === 204 || !response.data) {
    return null;
  }

  return response.data;
}

export async function createBookingApi(payload: CreateBookingPayload): Promise<ActiveBooking> {
  const response = await httpClient.post<ActiveBooking>('/bookings', payload);
  return response.data;
}

export async function getBookingByIdApi(
  bookingId: string,
  signal?: AbortSignal,
): Promise<ActiveBooking> {
  const response = await httpClient.get<ActiveBooking>(`/bookings/${bookingId}`, { signal });
  return response.data;
}

export async function getBookingOffersApi(
  bookingId: string,
  signal?: AbortSignal,
): Promise<BookingOfferSummary[]> {
  const response = await httpClient.get<BookingOfferSummary[]>(`/bookings/${bookingId}/offers`, {
    signal,
  });
  return response.data;
}

export async function triggerSearchRoundApi(
  bookingId: string,
  expectedRound?: number | null,
): Promise<SearchRoundResponse> {
  const response = await httpClient.post<SearchRoundResponse>(
    `/bookings/${bookingId}/search-rounds`,
    expectedRound != null ? { expectedRound } : {},
  );
  return response.data;
}

export async function cancelBookingApi(bookingId: string, reason?: string): Promise<ActiveBooking> {
  const response = await httpClient.post<ActiveBooking>(`/bookings/${bookingId}/cancel`, {
    reason: reason?.trim() || undefined,
  });
  return response.data;
}
