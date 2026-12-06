import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import * as bookingApi from '@/features/bookings/api/bookingApi';
import { getReviewEligibility, formatBackendDateTime } from '@/features/bookings/utils/phase08Utils';
import * as providerApi from '@/features/provider/api/providerApi';
import { ProviderHomePage } from '@/features/provider/pages/ProviderHomePage';
import { useProviderGpsStore } from '@/features/provider/services/providerLocationService';
import { formatDateTimeShort, parseBackendDateTime } from '@/features/provider/utils/offerFormat';
import { useAuthStore } from '@/stores/authStore';
import type { IncomingOffer, ProviderProfileResponse } from '@/types/provider';

const BASE_PROFILE: ProviderProfileResponse = {
  id: 'prov-tz-1',
  businessName: 'Gara TZ Test',
  idDocumentUrl: 'https://example.com/id.png',
  businessLicenseUrl: null,
  address: 'Quận 5, TP.HCM',
  baseLat: 10.768,
  baseLng: 106.685,
  serviceRadiusKm: 10,
  approvalStatus: 'APPROVED',
  rejectionReason: null,
  isActive: true,
  ratingAvg: 5,
  ratingCount: 1,
  createdAt: '2026-12-06T00:00:00Z',
  updatedAt: '2026-12-06T00:00:00Z',
};

describe('Frontend UTC timestamp consistency (Offer, Countdown, Midnight)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useProviderGpsStore.setState({
      tracking: true,
      syncing: false,
      health: 'fresh',
      lastSampleAtMs: Date.now() - 5_000,
      lastSyncedAtMs: Date.now() - 5_000,
      accuracyM: 25,
      serverStale: false,
      lastUpdatedFlag: true,
      errorMessage: null,
      isStale: false,
    });
    useAuthStore.getState().setSession('tok-tz', {
      id: 'u-tz',
      fullName: 'Thợ TZ',
      email: 'tz@motofix.test',
      roles: ['PROVIDER'],
      currentRole: 'PROVIDER',
      gender: null,
    });
    vi.spyOn(bookingApi, 'getActiveBookingApi').mockResolvedValue(null);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('newly dispatched Offer with UTC Z expiresAt (+30m) is active immediately with ~30:00 countdown', async () => {
    const nowMs = new Date('2026-12-06T06:45:00Z').getTime();
    vi.setSystemTime(nowMs);

    const sentAt = new Date(nowMs).toISOString(); // 2026-12-06T06:45:00.000Z
    const expiresAt = new Date(nowMs + 30 * 60_000).toISOString(); // 2026-12-06T07:15:00.000Z

    const newOffer: IncomingOffer = {
      offerId: 'off-tz-1',
      bookingId: 'bk-tz-1',
      status: 'PENDING',
      problemDescription: 'Hết bình giữa đường',
      address: '227 Nguyễn Văn Cừ',
      latitude: 10.7629,
      longitude: 106.6821,
      vehicleBrand: 'Honda',
      vehicleModel: 'SH Mode',
      vehicleLicensePlate: '59A1-55566',
      media: null,
      distanceM: 900,
      routeDurationSeconds: 180,
      sentAt,
      expiresAt,
      estimatedMin: null,
      estimatedMax: null,
      estimatedArrivalMinutes: null,
      note: null,
    };

    vi.spyOn(providerApi, 'getMyProviderProfileApi').mockResolvedValue(BASE_PROFILE);
    vi.spyOn(providerApi, 'getIncomingOffersApi').mockResolvedValue([newOffer]);
    vi.spyOn(providerApi, 'getAcceptedOffersApi').mockResolvedValue([]);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <ProviderHomePage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Honda SH Mode')).toBeInTheDocument();
    expect(screen.getByText(/Còn 30:00/i)).toBeInTheDocument();
    expect(screen.getByText(`Nhận lúc ${formatDateTimeShort(sentAt)}`)).toBeInTheDocument();
  });

  it('parses UTC Z timestamps consistently across midnight boundaries and review deadlines', () => {
    const beforeMidnightUtc = '2026-12-06T16:55:00Z'; // 23:55:00+07:00
    const afterMidnightUtc = '2026-12-06T17:05:00Z';  // 00:05:00+07:00 next day in VN

    const ms1 = parseBackendDateTime(beforeMidnightUtc)!;
    const ms2 = parseBackendDateTime(afterMidnightUtc)!;
    expect(ms2 - ms1).toBe(10 * 60_000);
    expect(formatBackendDateTime(beforeMidnightUtc)).not.toBe('—');

    const eligibility = getReviewEligibility(
      {
        status: 'COMPLETED',
        isReviewed: false,
        completedAt: '2026-12-01T17:00:00Z',
        reviewDeadline: '2026-12-08T17:00:00Z',
        updatedAt: '2026-12-01T17:00:00Z',
        createdAt: '2026-12-01T16:30:00Z',
      },
      new Date('2026-12-08T16:59:59Z').getTime(),
    );
    expect(eligibility.state).toBe('ELIGIBLE');

    const expiredEligibility = getReviewEligibility(
      {
        status: 'COMPLETED',
        isReviewed: false,
        completedAt: '2026-12-01T17:00:00Z',
        reviewDeadline: '2026-12-08T17:00:00Z',
        updatedAt: '2026-12-01T17:00:00Z',
        createdAt: '2026-12-01T16:30:00Z',
      },
      new Date('2026-12-08T17:00:00Z').getTime(),
    );
    expect(expiredEligibility.state).toBe('EXPIRED');
  });
});
