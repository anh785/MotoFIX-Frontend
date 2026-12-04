import type { BadgeTone } from '@/components/ui';
import type { UploadedMedia } from './media';

export type BookingStatus =
  | 'SEARCHING'
  | 'SELECTED_PROVIDER'
  | 'PROVIDER_SELECTED'
  | 'PROVIDER_EN_ROUTE'
  | 'INSPECTING'
  | 'AWAITING_QUOTE_APPROVAL'
  | 'IN_PROGRESS'
  | 'WAITING_PAYMENT'
  | 'COMPLETED'
  | 'CANCELLED';

export type PaymentMethod = 'CASH' | 'BANK_TRANSFER';

export type OfferStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED';

export interface ActiveBooking {
  id: string;
  status: BookingStatus;
  problemDescription: string;
  address: string | null;
  latitude: number;
  longitude: number;
  vehicleBrand: string | null;
  vehicleModel: string | null;
  vehicleLicensePlate: string | null;
  media: UploadedMedia[] | null;
  createdAt: string;
  updatedAt: string | null;
  completedAt: string | null;
  reviewDeadline: string | null;
  isReviewed: boolean | null;
  customerId: string;
  providerId: string | null;
  paymentMethod: PaymentMethod | null;
  totalAmount: number | null;
  searchRound: number | null;
  totalProviders: number | null;
  searchRadiusKm: number | null;
  lastSearchAt: string | null;
  nextSearchAvailableAt: string | null;
  canSearchAgain: boolean | null;
}

export interface CreateBookingPayload {
  problemDescription: string;
  address: string;
  latitude: number;
  longitude: number;
  vehicleBrand: string;
  vehicleModel: string;
  vehicleLicensePlate?: string;
  media?: UploadedMedia[];
}

export interface BookingOfferSummary {
  id: string;
  offerId: string;
  bookingId: string;
  status: OfferStatus;
  estimatedMin: number | null;
  estimatedMax: number | null;
  estimatedArrivalMinutes: number | null;
  note: string | null;
  distanceM: number | null;
  routeDurationSeconds: number | null;
  createdAt: string;
  expiresAt: string | null;
  providerId: string;
  businessName: string | null;
  fullName: string | null;
  phone: string | null;
  avatarUrl: string | null;
  ratingAvg: number | null;
  ratingCount: number;
  baseLat: number | null;
  baseLng: number | null;
}

export interface SearchRoundResponse {
  round: number;
  radiusKm: number;
  candidatesCount: number | null;
  totalProviders: number | null;
  message: string;
  searchRound: number;
  searchRadiusKm: number;
  lastSearchAt: string | null;
  nextSearchAvailableAt: string | null;
  canSearchAgain: boolean;
}

export type BookingSyncEventType =
  | 'OFFER_NEW'
  | 'OFFER_REFRESHED'
  | 'OFFER_ACCEPTED'
  | 'OFFER_DECLINED'
  | 'OFFER_EXPIRED'
  | 'SEARCH_ROUND_UPDATED'
  | 'PROVIDER_SELECTED'
  | 'BOOKING_STATUS_CHANGED'
  | 'BOOKING_CANCELLED';

export interface BookingSyncEvent {
  eventId: string;
  eventType: BookingSyncEventType | string;
  bookingId: string;
  offerId?: string | null;
  status?: BookingStatus | null;
  statusOrder?: number | null;
  timestamp?: string;
  message?: string | null;
  data?: unknown;
  snapshotUrl?: string | null;
}

export const BOOKING_STATUS_META: Record<BookingStatus, { label: string; tone: BadgeTone }> = {
  SEARCHING: { label: 'Đang tìm thợ', tone: 'info' },
  SELECTED_PROVIDER: { label: 'Đã chọn thợ', tone: 'info' },
  PROVIDER_SELECTED: { label: 'Đã chọn thợ', tone: 'info' },
  PROVIDER_EN_ROUTE: { label: 'Thợ đang đến', tone: 'info' },
  INSPECTING: { label: 'Đang kiểm tra', tone: 'warning' },
  AWAITING_QUOTE_APPROVAL: { label: 'Chờ duyệt báo giá', tone: 'warning' },
  IN_PROGRESS: { label: 'Đang sửa chữa', tone: 'warning' },
  WAITING_PAYMENT: { label: 'Chờ thanh toán', tone: 'warning' },
  COMPLETED: { label: 'Hoàn thành', tone: 'success' },
  CANCELLED: { label: 'Đã hủy', tone: 'danger' },
};
