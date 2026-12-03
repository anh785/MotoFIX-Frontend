import { httpClient } from '@/api/httpClient';
import type {
  LoginRequest,
  LoginResponse,
  MessageResponse,
  UserProfileResponse,
} from '@/types/auth';

export async function loginApi(payload: LoginRequest): Promise<LoginResponse> {
  const response = await httpClient.post<LoginResponse>('/auth/login', payload);
  return response.data;
}

export async function refreshApi(): Promise<LoginResponse> {
  const response = await httpClient.post<LoginResponse>('/auth/refresh');
  return response.data;
}

export async function logoutApi(): Promise<MessageResponse> {
  const response = await httpClient.post<MessageResponse>('/auth/logout');
  return response.data;
}

export async function getCurrentUserProfileApi(signal?: AbortSignal): Promise<UserProfileResponse> {
  const response = await httpClient.get<UserProfileResponse>('/users/me', { signal });
  return response.data;
}
