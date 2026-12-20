import { httpClient } from '@/api/httpClient';
import { normalizeSpringPage } from '@/features/bookings/utils/phase08Utils';
import type {
  AdminBookingDetailResponse,
  AdminBookingSummaryResponse,
  AdminDashboardResponse,
  AdminUserDetailResponse,
  AdminUserSummaryResponse,
} from '@/types/admin';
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

export async function getAdminDashboardApi(
  days = 14,
  signal?: AbortSignal,
): Promise<AdminDashboardResponse> {
  const response = await httpClient.get<AdminDashboardResponse>('/admin/dashboard', {
    params: { days },
    signal,
  });
  return response.data;
}

export async function getAdminBookingsApi(
  params: { q?: string; status?: string; from?: string; to?: string; page?: number; size?: number },
  signal?: AbortSignal,
): Promise<SpringPage<AdminBookingSummaryResponse>> {
  const page = params.page ?? 0;
  const size = params.size ?? 10;
  const query: Record<string, string | number> = { page, size };
  if (params.q?.trim()) query.q = params.q.trim();
  if (params.status && params.status !== 'ALL') query.status = params.status;
  if (params.from?.trim()) query.from = params.from.trim();
  if (params.to?.trim()) query.to = params.to.trim();
  const response = await httpClient.get<RawSpringPage<AdminBookingSummaryResponse>>(
    '/admin/bookings',
    { params: query, signal },
  );
  return normalizeSpringPage<AdminBookingSummaryResponse>(response.data, page, size);
}

export async function getAdminBookingDetailApi(
  bookingId: string,
  signal?: AbortSignal,
): Promise<AdminBookingDetailResponse> {
  const response = await httpClient.get<AdminBookingDetailResponse>(
    `/admin/bookings/${bookingId}`,
    { signal },
  );
  return response.data;
}

export async function getAdminUsersApi(
  params: { q?: string; role?: string; status?: string; page?: number; size?: number },
  signal?: AbortSignal,
): Promise<SpringPage<AdminUserSummaryResponse>> {
  const page = params.page ?? 0;
  const size = params.size ?? 10;
  const query: Record<string, string | number> = { page, size };
  if (params.q?.trim()) query.q = params.q.trim();
  if (params.role && params.role !== 'ALL') query.role = params.role;
  if (params.status && params.status !== 'ALL') query.status = params.status;
  const response = await httpClient.get<RawSpringPage<AdminUserSummaryResponse>>('/admin/users', {
    params: query,
    signal,
  });
  return normalizeSpringPage<AdminUserSummaryResponse>(response.data, page, size);
}

export async function getAdminUserDetailApi(
  userId: string,
  signal?: AbortSignal,
): Promise<AdminUserDetailResponse> {
  const response = await httpClient.get<AdminUserDetailResponse>(`/admin/users/${userId}`, {
    signal,
  });
  return response.data;
}

export async function updateAdminUserStatusApi(
  userId: string,
  status: 'active' | 'locked',
): Promise<AdminUserDetailResponse> {
  const response = await httpClient.patch<AdminUserDetailResponse>(
    `/admin/users/${userId}/status`,
    { status },
  );
  return response.data;
}
