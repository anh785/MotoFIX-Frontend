import { describe, expect, it } from 'vitest';
import {
  formatDisplayDate,
  formatLocalDateIso,
  formatPaymentMethodLabel,
  getReviewEligibility,
  normalizeSpringPage,
} from '@/features/bookings/utils/phase08Utils';
import type { ActiveBooking } from '@/types/booking';

const BASE_BOOKING: ActiveBooking = {
  id: 'booking-1',
  status: 'COMPLETED',
  problemDescription: 'Xẹp lốp',
  address: '227 Nguyễn Văn Cừ',
  latitude: 10.76,
  longitude: 106.68,
  vehicleBrand: 'Honda',
  vehicleModel: 'Vision',
  vehicleLicensePlate: '59X3-12345',
  media: null,
  createdAt: '2026-12-01T10:00:00',
  updatedAt: '2026-12-01T10:30:00',
  completedAt: '2026-12-01T10:30:00',
  reviewDeadline: '2026-12-08T10:30:00',
  isReviewed: false,
  customerId: 'cust-1',
  providerId: 'prov-1',
  paymentMethod: 'CASH',
  totalAmount: 200_000,
  searchRound: 1,
  totalProviders: 1,
  searchRadiusKm: 3,
  lastSearchAt: null,
  nextSearchAvailableAt: null,
  canSearchAgain: false,
};

describe('phase08Utils', () => {
  it('normalizes both flat Spring Page and VIA_DTO nested page responses', () => {
    const flat = normalizeSpringPage({
      content: [BASE_BOOKING],
      number: 1,
      size: 10,
      totalElements: 15,
      totalPages: 2,
      first: false,
      last: true,
    });
    expect(flat).toEqual({
      content: [BASE_BOOKING],
      page: 1,
      size: 10,
      totalElements: 15,
      totalPages: 2,
      first: false,
      last: true,
    });

    const viaDto = normalizeSpringPage({
      content: [BASE_BOOKING],
      page: { number: 0, size: 10, totalElements: 22, totalPages: 3 },
    });
    expect(viaDto.page).toBe(0);
    expect(viaDto.totalElements).toBe(22);
    expect(viaDto.totalPages).toBe(3);
    expect(viaDto.first).toBe(true);
    expect(viaDto.last).toBe(false);
  });

  it('formats payment method labels and local dates without UTC drift', () => {
    expect(formatPaymentMethodLabel('CASH')).toBe('Tiền mặt');
    expect(formatPaymentMethodLabel('BANK_TRANSFER')).toBe('Chuyển khoản');
    expect(formatPaymentMethodLabel(null)).toBe('Chưa xác định');
    expect(formatDisplayDate('2026-12-05')).toBe('05/12/2026');
    expect(formatLocalDateIso(new Date(2026, 11, 5, 1, 15, 0))).toBe('2026-12-05');
  });

  it('enforces exact 168-hour reviewDeadline boundary and status/isReviewed checks', () => {
    const deadlineMs = new Date(2026, 11, 8, 10, 30, 0, 0).getTime();

    expect(
      getReviewEligibility({ ...BASE_BOOKING, status: 'WAITING_PAYMENT' }, deadlineMs - 10_000)
        .state,
    ).toBe('NOT_APPLICABLE');

    expect(
      getReviewEligibility({ ...BASE_BOOKING, isReviewed: true }, deadlineMs - 10_000).state,
    ).toBe('REVIEWED');

    expect(getReviewEligibility(BASE_BOOKING, deadlineMs - 1).state).toBe('ELIGIBLE');
    expect(getReviewEligibility(BASE_BOOKING, deadlineMs).state).toBe('EXPIRED');
    expect(getReviewEligibility(BASE_BOOKING, deadlineMs + 5000).state).toBe('EXPIRED');
  });
});

