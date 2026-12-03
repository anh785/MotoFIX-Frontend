export type UserRole = 'CUSTOMER' | 'PROVIDER' | 'ADMIN';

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
