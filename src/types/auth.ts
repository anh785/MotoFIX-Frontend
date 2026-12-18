export type UserRole = 'CUSTOMER' | 'PROVIDER' | 'ADMIN';

export type SwitchableRole = 'CUSTOMER' | 'PROVIDER';

export type Gender = 'MALE' | 'FEMALE' | 'OTHER';

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  roles: string[];
  currentRole: string | null;
  gender: string | null;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  accessToken: string;
  tokenType: string;
  user: AuthUser;
}

export type GoogleAuthStatus = 'AUTHENTICATED' | 'REGISTRATION_REQUIRED' | 'LINK_REQUIRED';

export interface GoogleProfilePreview {
  email: string;
  fullName: string | null;
  avatarUrl: string | null;
}

export interface GoogleAuthRequest {
  idToken: string;
}

export interface GoogleCompleteRegistrationRequest {
  idToken: string;
  fullName: string;
  phone: string;
  gender?: Gender | null;
  avatarUrl?: string | null;
}

export interface GoogleLinkAccountRequest {
  idToken: string;
  password: string;
}

export interface GoogleAuthResponse {
  status: GoogleAuthStatus;
  accessToken?: string;
  tokenType?: string;
  user?: AuthUser;
  googleProfile?: GoogleProfilePreview | null;
  message?: string | null;
}

export interface RegisterRequest {
  fullName: string;
  email: string;
  phone: string;
  password: string;
}

export interface RegisterResponse {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  roles: string[];
  status: string;
}

export interface ForgotPasswordRequest {
  email: string;
}

export interface ResetPasswordWithTokenRequest {
  email: string;
  token: string;
  newPassword: string;
  confirmPassword: string;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

export interface SwitchRoleRequest {
  targetRole: SwitchableRole;
}

export interface SwitchRoleResponse {
  currentRole: string;
  token: string;
  message: string;
}

export interface UserProfileResponse {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  avatarUrl: string | null;
  status: string;
  roles: string[];
  createdAt: string;
  updatedAt: string;
  gender: Gender | null;
  currentRole: string | null;
}

export interface UpdateUserProfileRequest {
  fullName?: string;
  phone?: string;
  avatarUrl?: string;
  gender?: Gender | null;
}

export interface MessageResponse {
  message: string;
}

export interface BackendErrorResponse {
  status?: number;
  message?: string;
  timestamp?: string;
  bookingId?: string;
  bookingStatus?: string;
}
