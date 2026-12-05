import { normalizeApiError } from '@/api/errorHandler';
import { httpClient } from '@/api/httpClient';
import { normalizeSpringPage } from '@/features/bookings/utils/phase08Utils';
import type {
  ActiveBooking,
  BookingHistoryStatus,
  RawSpringPage,
  ReviewResponse,
  SpringPage,
} from '@/types/booking';
import type {
  AcceptOfferRequest,
  DeclineOfferRequest,
  IncomingOffer,
  OfferResultResponse,
  ProviderLocationResponse,
  ProviderProfileRequest,
  ProviderProfileResponse,
  ProviderRevenueResponse,
  PublicProviderProfileResponse,
  UpdateProviderLocationRequest,
} from '@/types/provider';

export async function getMyProviderProfileApi(
  signal?: AbortSignal,
): Promise<ProviderProfileResponse | null> {
  try {
    const response = await httpClient.get<ProviderProfileResponse>('/providers/me', { signal });
    return response.data;
  } catch (err) {
    const apiErr = normalizeApiError(err);
    if (apiErr.status === 404) {
      return null;
    }
    throw err;
  }
}

export async function registerProviderProfileApi(
  payload: ProviderProfileRequest,
): Promise<ProviderProfileResponse> {
  const response = await httpClient.post<ProviderProfileResponse>('/providers/register', payload);
  return response.data;
}

export async function updateProviderProfileApi(
  payload: ProviderProfileRequest,
): Promise<ProviderProfileResponse> {
  const response = await httpClient.put<ProviderProfileResponse>('/providers/me', payload);
  return response.data;
}

export async function updateProviderActiveApi(isActive: boolean): Promise<ProviderProfileResponse> {
  const response = await httpClient.patch<ProviderProfileResponse>('/providers/me/active', {
    isActive,
  });
  return response.data;
}

export async function updateProviderLocationApi(
  payload: UpdateProviderLocationRequest,
): Promise<ProviderLocationResponse> {
  const response = await httpClient.put<ProviderLocationResponse>(
    '/providers/me/location',
    payload,
  );
  return response.data;
}

export async function getIncomingOffersApi(signal?: AbortSignal): Promise<IncomingOffer[]> {
  const response = await httpClient.get<IncomingOffer[]>('/providers/incoming-offers', { signal });
  return Array.isArray(response.data) ? response.data : [];
}

export async function getIncomingOfferDetailApi(
  offerId: string,
  signal?: AbortSignal,
): Promise<IncomingOffer> {
  const response = await httpClient.get<IncomingOffer>(`/providers/incoming-offers/${offerId}`, {
    signal,
  });
  return response.data;
}

export async function getAcceptedOffersApi(signal?: AbortSignal): Promise<IncomingOffer[]> {
  const response = await httpClient.get<IncomingOffer[]>('/providers/accepted-offers', { signal });
  return Array.isArray(response.data) ? response.data : [];
}

export async function getAcceptedOfferDetailApi(
  offerId: string,
  signal?: AbortSignal,
): Promise<IncomingOffer> {
  const response = await httpClient.get<IncomingOffer>(`/providers/accepted-offers/${offerId}`, {
    signal,
  });
  return response.data;
}

export async function acceptOfferApi(
  offerId: string,
  payload: AcceptOfferRequest,
): Promise<OfferResultResponse> {
  const response = await httpClient.post<OfferResultResponse>(
    `/bookings/${offerId}/offer/accept`,
    payload,
  );
  return response.data;
}

export async function rejectOfferApi(
  offerId: string,
  payload: DeclineOfferRequest,
): Promise<OfferResultResponse> {
  const response = await httpClient.post<OfferResultResponse>(
    `/bookings/${offerId}/offer/reject`,
    payload,
  );
  return response.data;
}

export async function getProviderBookingsApi(
  params: { status?: BookingHistoryStatus; page?: number; size?: number },
  signal?: AbortSignal,
): Promise<SpringPage<ActiveBooking>> {
  const page = params.page ?? 0;
  const size = params.size ?? 10;
  const response = await httpClient.get<RawSpringPage<ActiveBooking>>('/providers/bookings', {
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

export async function getProviderRevenueApi(
  date?: string,
  signal?: AbortSignal,
): Promise<ProviderRevenueResponse> {
  const response = await httpClient.get<ProviderRevenueResponse>('/providers/me/revenue', {
    params: date ? { date } : undefined,
    signal,
  });
  return response.data;
}

export async function getPublicProviderProfileApi(
  providerId: string,
  signal?: AbortSignal,
): Promise<PublicProviderProfileResponse> {
  const response = await httpClient.get<PublicProviderProfileResponse>(`/providers/${providerId}`, {
    signal,
  });
  return response.data;
}

export async function getProviderReviewsApi(
  providerId: string,
  signal?: AbortSignal,
): Promise<ReviewResponse[]> {
  const response = await httpClient.get<ReviewResponse[]>(`/providers/${providerId}/reviews`, {
    signal,
  });
  return Array.isArray(response.data) ? response.data : [];
}

export type ProviderDocumentType = 'id-document' | 'business-license';

export interface SignedDocumentUrlResponse {
  url: string;
  expiresInSeconds: number;
}

export async function getMyProviderDocumentSignedUrlApi(
  docType: ProviderDocumentType,
  signal?: AbortSignal,
): Promise<SignedDocumentUrlResponse> {
  const response = await httpClient.get<SignedDocumentUrlResponse>(
    `/providers/me/documents/${docType}/signed-url`,
    { signal },
  );
  return response.data;
}
