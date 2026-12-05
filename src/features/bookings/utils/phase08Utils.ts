import { parseBackendDateTime } from '@/features/provider/utils/offerFormat';
import type { ActiveBooking, PaymentMethod, RawSpringPage, SpringPage } from '@/types/booking';

const REVIEW_WINDOW_MS = 168 * 60 * 60 * 1000;

export function normalizeSpringPage<T>(
  raw: RawSpringPage<T> | null | undefined,
  fallbackPage = 0,
  fallbackSize = 10,
): SpringPage<T> {
  const content = Array.isArray(raw?.content) ? raw.content : [];
  const meta = raw?.page;
  const page = typeof meta?.number === 'number' ? meta.number : (raw?.number ?? fallbackPage);
  const size = typeof meta?.size === 'number' ? meta.size : (raw?.size ?? fallbackSize);
  const totalElements =
    typeof meta?.totalElements === 'number'
      ? meta.totalElements
      : (raw?.totalElements ?? content.length);
  const totalPages =
    typeof meta?.totalPages === 'number'
      ? meta.totalPages
      : (raw?.totalPages ?? Math.max(1, Math.ceil(totalElements / Math.max(1, size))));
  const first = raw?.first ?? page <= 0;
  const last = raw?.last ?? page >= Math.max(0, totalPages - 1);

  return {
    content,
    page,
    size,
    totalElements,
    totalPages,
    first,
    last,
  };
}

export function formatPaymentMethodLabel(method?: PaymentMethod | null): string {
  if (method === 'CASH') return 'Tiền mặt';
  if (method === 'BANK_TRANSFER') return 'Chuyển khoản';
  return 'Chưa xác định';
}

export function formatLocalDateIso(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatDisplayDate(isoDate?: string | null): string {
  if (!isoDate) return '—';
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  const ms = parseBackendDateTime(isoDate);
  if (!ms) return isoDate;
  return new Date(ms).toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function formatBackendDateTime(raw?: string | null): string {
  const ms = parseBackendDateTime(raw);
  if (!ms) return '—';
  return new Date(ms).toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export type ReviewEligibilityState = 'NOT_APPLICABLE' | 'REVIEWED' | 'EXPIRED' | 'ELIGIBLE';

export interface ReviewEligibility {
  state: ReviewEligibilityState;
  deadlineMs: number | null;
  remainingMs: number;
  remainingText: string;
}

export function formatRemainingReviewTime(remainingMs: number): string {
  if (remainingMs <= 0) return 'Đã hết hạn đánh giá';
  const totalMinutes = Math.floor(remainingMs / 60_000);
  if (totalMinutes < 60) {
    const mins = Math.max(1, totalMinutes);
    return `Còn ${mins} phút để đánh giá`;
  }
  const totalHours = Math.floor(remainingMs / 3_600_000);
  if (totalHours < 24) {
    return `Còn ${totalHours} giờ để đánh giá`;
  }
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return remHours > 0
    ? `Còn ${days} ngày ${remHours} giờ để đánh giá`
    : `Còn ${days} ngày để đánh giá`;
}

export function getReviewEligibility(
  booking: Pick<
    ActiveBooking,
    'status' | 'isReviewed' | 'reviewDeadline' | 'completedAt' | 'updatedAt' | 'createdAt'
  >,
  nowMs: number = Date.now(),
): ReviewEligibility {
  if (booking.status !== 'COMPLETED') {
    return { state: 'NOT_APPLICABLE', deadlineMs: null, remainingMs: 0, remainingText: '' };
  }

  const explicitDeadlineMs = parseBackendDateTime(booking.reviewDeadline);
  const fallbackCompletedMs = parseBackendDateTime(
    booking.completedAt ?? booking.updatedAt ?? booking.createdAt,
  );
  const deadlineMs =
    explicitDeadlineMs ??
    (fallbackCompletedMs != null ? fallbackCompletedMs + REVIEW_WINDOW_MS : null);

  if (booking.isReviewed) {
    return {
      state: 'REVIEWED',
      deadlineMs,
      remainingMs: 0,
      remainingText: 'Đã đánh giá',
    };
  }

  if (deadlineMs == null || nowMs >= deadlineMs) {
    return {
      state: 'EXPIRED',
      deadlineMs,
      remainingMs: 0,
      remainingText: 'Đã hết hạn đánh giá (168 giờ)',
    };
  }

  const remainingMs = deadlineMs - nowMs;
  return {
    state: 'ELIGIBLE',
    deadlineMs,
    remainingMs,
    remainingText: formatRemainingReviewTime(remainingMs),
  };
}

export function formatShortBookingCode(bookingId: string): string {
  const cleaned = bookingId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  if (cleaned.length <= 8) return `#${cleaned}`;
  return `#${cleaned.slice(0, 8)}`;
}
