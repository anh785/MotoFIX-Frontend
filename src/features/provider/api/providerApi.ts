import { normalizeApiError } from '@/api/errorHandler';
import { httpClient } from '@/api/httpClient';
import type {
  AcceptOfferRequest,
  DeclineOfferRequest,
  IncomingOffer,
  OfferResultResponse,
  ProviderLocationResponse,
  ProviderProfileRequest,
  ProviderProfileResponse,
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
