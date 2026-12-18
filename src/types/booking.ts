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
  currentRoundCandidatesCount?: number | null;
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
  currentRoundCandidatesCount?: number | null;
}

export type QuoteItemType = 'LABOR' | 'PART';

export type QuoteStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'SUPERSEDED' | 'CANCELLED';

export interface CreateQuoteItemPayload {
  item_type: QuoteItemType;
  name: string;
  quantity: number;
  unit_price: number;
  description?: string;
}

export interface CreateQuotePayload {
  diagnosis_note: string;
  items: CreateQuoteItemPayload[];
}

export interface QuoteItemResponse {
  id: string;
  itemId: string;
  itemType: QuoteItemType;
  name: string;
  quantity: number;
  unitPrice: number;
  description: string | null;
  amount: number;
  createdAt: string;
}

export interface QuoteResponse {
  id: string;
  quoteId: string;
  bookingId: string;
  version: number;
  basedOnQuoteId: string | null;
  diagnosisNote: string;
  totalAmount: number;
  status: QuoteStatus;
  createdAt: string;
  respondedAt: string | null;
  items: QuoteItemResponse[];
}

export interface BookingProviderLocationResponse {
  bookingId: string;
  providerId: string;
  latitude: number;
  longitude: number;
  accuracyM: number;
  heading: number | null;
  speedMps: number | null;
  recordedAt: string;
  updatedAt: string;
  stale: boolean;
  message: string | null;
}

export interface RouteStepResponse {
  instruction: string;
  distanceM: number;
  durationSeconds: number;
  name: string | null;
  maneuverType: string | null;
  maneuverModifier: string | null;
  location: [number, number] | number[] | null;
}

export interface RouteGeometry {
  type: 'LineString';
  coordinates: [number, number][];
}

export interface BookingRouteResponse {
  bookingId: string;
  distanceM: number;
  durationSeconds: number;
  estimatedArrivalMinutes: number;
  geometry: RouteGeometry | Record<string, unknown> | string | null;
  steps: RouteStepResponse[] | null;
  calculatedAt: string | null;
  originRecordedAt: string | null;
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
  | 'QUOTE_NEW'
  | 'QUOTE_REVISED'
  | 'QUOTE_ACCEPTED'
  | 'QUOTE_ROLLBACK'
  | 'BOOKING_COMPLETED_REPAIR'
  | 'PROVIDER_LOCATION_UPDATED'
  | 'CHAT_MESSAGE'
  | 'PAYMENT_CONFIRMED'
  | 'BOOKING_CANCELLED';

export interface BookingSyncEvent {
  eventId: string;
  eventType: BookingSyncEventType | string;
  bookingId: string;
  offerId?: string | null;
  status?: BookingStatus | null;
  quoteVersion?: number | null;
  statusOrder?: number | null;
  timestamp?: string;
  actorId?: string | null;
  message?: string | null;
  data?: unknown;
  snapshotUrl?: string | null;
}

export function isProviderSelectedStatus(status?: BookingStatus | null): boolean {
  return status === 'SELECTED_PROVIDER' || status === 'PROVIDER_SELECTED';
}

export function getBookingFlowStepIndex(status?: BookingStatus | null): number {
  switch (status) {
    case 'SEARCHING':
      return 0;
    case 'SELECTED_PROVIDER':
    case 'PROVIDER_SELECTED':
    case 'PROVIDER_EN_ROUTE':
      return 1;
    case 'INSPECTING':
    case 'AWAITING_QUOTE_APPROVAL':
      return 2;
    case 'IN_PROGRESS':
      return 3;
    case 'WAITING_PAYMENT':
      return 4;
    case 'COMPLETED':
      return 5;
    default:
      return 0;
  }
}

export const BOOKING_STATUS_META: Record<BookingStatus, { label: string; tone: BadgeTone }> = {
  SEARCHING: { label: 'Đang tìm thợ', tone: 'info' },
  SELECTED_PROVIDER: { label: 'Đã chọn thợ', tone: 'info' },
  PROVIDER_SELECTED: { label: 'Đã chọn thợ', tone: 'info' },
  PROVIDER_EN_ROUTE: { label: 'Thợ đang đến', tone: 'info' },
  INSPECTING: { label: 'Đang kiểm tra xe', tone: 'warning' },
  AWAITING_QUOTE_APPROVAL: { label: 'Chờ duyệt báo giá', tone: 'warning' },
  IN_PROGRESS: { label: 'Đang sửa chữa', tone: 'warning' },
  WAITING_PAYMENT: { label: 'Chờ thanh toán', tone: 'warning' },
  COMPLETED: { label: 'Đã hoàn thành', tone: 'success' },
  CANCELLED: { label: 'Đã hủy', tone: 'danger' },
};

export type BookingHistoryStatus = 'COMPLETED' | 'CANCELLED';

export type BookingHistoryFilter = 'ALL' | BookingHistoryStatus;

export interface ConfirmPaymentPayload {
  method: PaymentMethod;
}

export interface CreateReviewPayload {
  rating: number;
  comment?: string;
}

export interface ReviewResponse {
  id: string;
  bookingId: string;
  providerId: string;
  rating: number;
  comment: string | null;
  customerName: string | null;
  createdAt: string;
}

export interface SpringPage<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  first: boolean;
  last: boolean;
}

export interface RawSpringPage<T> {
  content?: T[] | null;
  number?: number;
  size?: number;
  totalElements?: number;
  totalPages?: number;
  first?: boolean;
  last?: boolean;
  page?: {
    size?: number;
    number?: number;
    totalElements?: number;
    totalPages?: number;
  };
}

export const QUOTE_STATUS_META: Record<QuoteStatus, { label: string; tone: BadgeTone }> = {
  PENDING: { label: 'Chờ khách duyệt', tone: 'warning' },
  ACCEPTED: { label: 'Đang áp dụng', tone: 'success' },
  SUPERSEDED: { label: 'Đã thay thế', tone: 'neutral' },
  CANCELLED: { label: 'Đã hủy', tone: 'danger' },
  DECLINED: { label: 'Đã từ chối', tone: 'danger' },
};
