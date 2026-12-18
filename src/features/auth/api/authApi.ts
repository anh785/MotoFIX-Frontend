import { httpClient } from '@/api/httpClient';
import type {
  ChangePasswordRequest,
  ForgotPasswordRequest,
  GoogleAuthRequest,
  GoogleAuthResponse,
  GoogleCompleteRegistrationRequest,
  GoogleLinkAccountRequest,
  LoginRequest,
  LoginResponse,
  MessageResponse,
  RegisterRequest,
  RegisterResponse,
  ResetPasswordWithTokenRequest,
  SwitchRoleRequest,
  SwitchRoleResponse,
  UpdateUserProfileRequest,
  UserProfileResponse,
} from '@/types/auth';

export async function registerApi(payload: RegisterRequest): Promise<RegisterResponse> {
  const response = await httpClient.post<RegisterResponse>('/auth/register', payload);
  return response.data;
}

export async function loginApi(payload: LoginRequest): Promise<LoginResponse> {
  const response = await httpClient.post<LoginResponse>('/auth/login', payload);
  return response.data;
}

export async function googleAuthApi(payload: GoogleAuthRequest): Promise<GoogleAuthResponse> {
  const response = await httpClient.post<GoogleAuthResponse>('/auth/google', payload);
  return response.data;
}

export async function completeGoogleRegistrationApi(
  payload: GoogleCompleteRegistrationRequest,
): Promise<LoginResponse> {
  const response = await httpClient.post<LoginResponse>('/auth/google/complete', payload);
  return response.data;
}

export async function linkGoogleAccountApi(
  payload: GoogleLinkAccountRequest,
): Promise<LoginResponse> {
  const response = await httpClient.post<LoginResponse>('/auth/google/link', payload);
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

export async function forgotPasswordApi(payload: ForgotPasswordRequest): Promise<MessageResponse> {
  const response = await httpClient.post<MessageResponse>('/auth/forgot-password', payload);
  return response.data;
}

export async function resetPasswordWithTokenApi(
  payload: ResetPasswordWithTokenRequest,
): Promise<MessageResponse> {
  const response = await httpClient.post<MessageResponse>(
    '/auth/reset-password-with-token',
    payload,
  );
  return response.data;
}

export async function changePasswordApi(payload: ChangePasswordRequest): Promise<MessageResponse> {
  const response = await httpClient.post<MessageResponse>('/auth/reset-password', payload);
  return response.data;
}

export async function switchRoleApi(payload: SwitchRoleRequest): Promise<SwitchRoleResponse> {
  const response = await httpClient.patch<SwitchRoleResponse>('/users/me/current-role', payload);
  return response.data;
}

export async function getCurrentUserProfileApi(signal?: AbortSignal): Promise<UserProfileResponse> {
  const response = await httpClient.get<UserProfileResponse>('/users/me', { signal });
  return response.data;
}

export async function updateUserProfileApi(
  payload: UpdateUserProfileRequest,
): Promise<UserProfileResponse> {
  const response = await httpClient.put<UserProfileResponse>('/users/me', payload);
  return response.data;
}
