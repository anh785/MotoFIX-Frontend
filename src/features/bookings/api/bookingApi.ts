import { httpClient } from '@/api/httpClient';
import { normalizeSpringPage } from '@/features/bookings/utils/phase08Utils';
import type {
  ActiveBooking,
  BookingHistoryStatus,
  BookingOfferSummary,
  BookingProviderLocationResponse,
  BookingRouteResponse,
  CreateBookingPayload,
  CreateQuotePayload,
  CreateReviewPayload,
  PaymentMethod,
  QuoteResponse,
  RawSpringPage,
  ReviewResponse,
  SearchRoundResponse,
  SpringPage,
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

export async function selectBookingOfferApi(
  bookingId: string,
  offerId: string,
): Promise<ActiveBooking> {
  const response = await httpClient.post<ActiveBooking>(
    `/bookings/${bookingId}/offers/${offerId}/select`,
  );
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

export async function confirmEnRouteApi(bookingId: string): Promise<ActiveBooking> {
  const response = await httpClient.patch<ActiveBooking>(`/bookings/${bookingId}/en-route`);
  return response.data;
}

export async function confirmArrivedApi(bookingId: string): Promise<ActiveBooking> {
  const response = await httpClient.patch<ActiveBooking>(`/bookings/${bookingId}/arrived`);
  return response.data;
}

export async function completeBookingApi(bookingId: string): Promise<ActiveBooking> {
  const response = await httpClient.patch<ActiveBooking>(`/bookings/${bookingId}/complete`);
  return response.data;
}

export async function cancelBookingApi(bookingId: string, reason?: string): Promise<ActiveBooking> {
  const response = await httpClient.post<ActiveBooking>(`/bookings/${bookingId}/cancel`, {
    reason: reason?.trim() || undefined,
  });
  return response.data;
}

export async function getBookingProviderLocationApi(
  bookingId: string,
  signal?: AbortSignal,
): Promise<BookingProviderLocationResponse> {
  const response = await httpClient.get<BookingProviderLocationResponse>(
    `/bookings/${bookingId}/provider-location`,
    { signal },
  );
  return response.data;
}

export async function getBookingRouteApi(
  bookingId: string,
  signal?: AbortSignal,
): Promise<BookingRouteResponse> {
  const response = await httpClient.get<BookingRouteResponse>(`/bookings/${bookingId}/route`, {
    signal,
  });
  return response.data;
}

export async function getBookingQuotesApi(
  bookingId: string,
  signal?: AbortSignal,
): Promise<QuoteResponse[]> {
  const response = await httpClient.get<QuoteResponse[]>(`/bookings/${bookingId}/quotes`, {
    signal,
  });
  return response.data;
}

export async function getBookingQuoteDetailApi(
  bookingId: string,
  quoteId: string,
  signal?: AbortSignal,
): Promise<QuoteResponse> {
  const response = await httpClient.get<QuoteResponse>(`/bookings/${bookingId}/quotes/${quoteId}`, {
    signal,
  });
  return response.data;
}

export async function createInitialQuoteApi(
  bookingId: string,
  payload: CreateQuotePayload,
): Promise<QuoteResponse> {
  const response = await httpClient.post<QuoteResponse>(`/bookings/${bookingId}/quotes`, payload);
  return response.data;
}

export async function reviseQuoteApi(
  bookingId: string,
  payload: CreateQuotePayload,
): Promise<QuoteResponse> {
  const response = await httpClient.post<QuoteResponse>(
    `/bookings/${bookingId}/quotes/revise`,
    payload,
  );
  return response.data;
}

export async function acceptQuoteApi(bookingId: string, quoteId: string): Promise<QuoteResponse> {
  const response = await httpClient.post<QuoteResponse>(
    `/bookings/${bookingId}/quotes/${quoteId}/accept`,
  );
  return response.data;
}

export async function rollbackQuoteApi(bookingId: string): Promise<QuoteResponse> {
  const response = await httpClient.post<QuoteResponse>(`/bookings/${bookingId}/quotes/rollback`);
  return response.data;
}

export async function confirmBookingPaymentApi(
  bookingId: string,
  method: PaymentMethod,
): Promise<ActiveBooking> {
  const response = await httpClient.patch<ActiveBooking>(`/bookings/${bookingId}/payment/confirm`, {
    method,
  });
  return response.data;
}

export async function createBookingReviewApi(
  bookingId: string,
  payload: CreateReviewPayload,
): Promise<ReviewResponse> {
  const response = await httpClient.post<ReviewResponse>(`/bookings/${bookingId}/review`, payload);
  return response.data;
}

export async function getCustomerBookingsApi(
  params: { status?: BookingHistoryStatus; page?: number; size?: number },
  signal?: AbortSignal,
): Promise<SpringPage<ActiveBooking>> {
  const page = params.page ?? 0;
  const size = params.size ?? 10;
  const response = await httpClient.get<RawSpringPage<ActiveBooking>>('/bookings', {
    params: {
      ...(params.status ? { status: params.status } : {}),
      page,
      size,
      sort: 'createdAt,desc',
    },
    signal,
  });
  return normalizeSpringPage(response.data, page, size);
}
