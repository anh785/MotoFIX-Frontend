import type { BookingStatus, PaymentMethod, QuoteResponse } from './booking';
import type { ProviderApprovalStatus as ApprovalStatus } from './provider';

export interface AdminDailyBookingPoint {
  date: string;
  total: number;
  completed: number;
  cancelled: number;
  active: number;
}

export interface AdminDashboardResponse {
  totalCustomers: number;
  totalProviders: number;
  approvedProviders: number;
  pendingProviders: number;
  rejectedProviders: number;
  onlineProviders: number;
  availableProviders: number;
  totalBookings: number;
  activeBookings: number;
  completedBookings: number;
  cancelledBookings: number;
  successRatePercent: number;
  successRateFormula: string;
  days: number;
  dailyBookings: AdminDailyBookingPoint[];
}

export interface AdminBookingSummaryResponse {
  id: string;
  shortCode: string;
  status: BookingStatus;
  createdAt: string;
  updatedAt?: string | null;
  completedAt?: string | null;
  address?: string | null;
  vehicleBrand?: string | null;
  vehicleModel?: string | null;
  vehicleLicensePlate?: string | null;
  customerId?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  providerId?: string | null;
  providerBusinessName?: string | null;
  paymentMethod?: PaymentMethod | null;
  finalAmount?: number | null;
  reviewRating?: number | null;
}

export interface AdminBookingDetailResponse {
  id: string;
  shortCode: string;
  status: BookingStatus;
  problemDescription?: string | null;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  vehicleBrand?: string | null;
  vehicleModel?: string | null;
  vehicleLicensePlate?: string | null;
  customer?: {
    id: string;
    fullName: string;
    email: string;
    phone: string;
    status: string;
  } | null;
  provider?: {
    id: string;
    userId?: string | null;
    businessName?: string | null;
    ownerName?: string | null;
    phone?: string | null;
    address?: string | null;
    approvalStatus?: ApprovalStatus | null;
    ratingAvg?: number | null;
  } | null;
  quotes: QuoteResponse[];
  paymentMethod?: PaymentMethod | null;
  finalAmount?: number | null;
  review?: {
    id: string;
    rating: number;
    comment?: string | null;
    createdAt: string;
  } | null;
  createdAt: string;
  updatedAt?: string | null;
  completedAt?: string | null;
}

export interface AdminUserSummaryResponse {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  avatarUrl?: string | null;
  status: string;
  roles: string[];
  currentRole?: string | null;
  authProvider?: string | null;
  providerApprovalStatus?: ApprovalStatus | null;
  providerIsActive?: boolean | null;
  createdAt: string;
}

export interface AdminUserDetailResponse {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  avatarUrl?: string | null;
  gender?: string | null;
  status: string;
  roles: string[];
  currentRole?: string | null;
  authProvider?: string | null;
  createdAt: string;
  updatedAt?: string | null;
  customerTotalBookings: number;
  customerCompletedBookings: number;
  customerCancelledBookings: number;
  activeBookingsCount: number;
  providerProfile?: {
    id: string;
    businessName?: string | null;
    address?: string | null;
    approvalStatus: ApprovalStatus;
    isActive: boolean;
    ratingAvg?: number | null;
    ratingCount: number;
    providerTotalBookings: number;
    providerCompletedBookings: number;
  } | null;
}
