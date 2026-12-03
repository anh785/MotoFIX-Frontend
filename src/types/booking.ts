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
