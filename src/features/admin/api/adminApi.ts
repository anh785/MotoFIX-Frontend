import { httpClient } from '@/api/httpClient';
import { normalizeSpringPage } from '@/features/bookings/utils/phase08Utils';
import type { RawSpringPage, SpringPage } from '@/types/booking';
import type { ProviderProfileResponse } from '@/types/provider';

export async function getPendingProvidersApi(
  page = 0,
  size = 10,
  signal?: AbortSignal,
): Promise<SpringPage<ProviderProfileResponse>> {
  const response = await httpClient.get<RawSpringPage<ProviderProfileResponse>>(
    '/admin/providers/pending',
    {
      params: { page, size },
      signal,
    },
  );
  return normalizeSpringPage<ProviderProfileResponse>(response.data, page, size);
}

export async function approveProviderApi(providerId: string): Promise<ProviderProfileResponse> {
  const response = await httpClient.patch<ProviderProfileResponse>(
    `/admin/providers/${providerId}/approve`,
  );
  return response.data;
}

export async function rejectProviderApi(
  providerId: string,
  reason: string,
): Promise<ProviderProfileResponse> {
  const response = await httpClient.patch<ProviderProfileResponse>(
    `/admin/providers/${providerId}/reject`,
    { reason },
  );
  return response.data;
}

export async function getAdminProviderDocumentSignedUrlApi(
  providerId: string,
  docType: 'id-document' | 'business-license',
  signal?: AbortSignal,
): Promise<{ url: string; expiresInSeconds: number }> {
  const response = await httpClient.get<{ url: string; expiresInSeconds: number }>(
    `/admin/providers/${providerId}/documents/${docType}/signed-url`,
    { signal },
  );
  return response.data;
}
