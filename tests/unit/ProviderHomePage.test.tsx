import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as bookingApi from '@/features/bookings/api/bookingApi';
import * as providerApi from '@/features/provider/api/providerApi';
import { ProviderHomePage } from '@/features/provider/pages/ProviderHomePage';
import { useProviderGpsStore } from '@/features/provider/services/providerLocationService';
import { useAuthStore } from '@/stores/authStore';
import type { IncomingOffer, ProviderProfileResponse } from '@/types/provider';

function renderProviderHome() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <ProviderHomePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const BASE_PROFILE: ProviderProfileResponse = {
  id: 'prov-1',
  businessName: 'Gara Test',
  idDocumentUrl: 'https://example.com/id.png',
  businessLicenseUrl: null,
  address: 'Quận 5, TP.HCM',
  baseLat: 10.768,
  baseLng: 106.685,
  serviceRadiusKm: 10,
  approvalStatus: 'APPROVED',
  rejectionReason: null,
  isActive: true,
  ratingAvg: 4.8,
  ratingCount: 12,
  createdAt: null,
  updatedAt: null,
};

describe('ProviderHomePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useProviderGpsStore.setState({
      tracking: false,
      syncing: false,
      health: 'idle',
      lastSampleAtMs: null,
      lastSyncedAtMs: null,
      accuracyM: null,
      serverStale: false,
      lastUpdatedFlag: null,
      errorMessage: null,
      isStale: false,
    });
    useAuthStore.getState().setSession('tok-p1', {
      id: 'u-p1',
      fullName: 'Thợ Test',
      email: 'prov@motofix.test',
      roles: ['PROVIDER'],
      currentRole: 'PROVIDER',
      gender: null,
    });
    vi.spyOn(bookingApi, 'getActiveBookingApi').mockResolvedValue(null);
  });

  it('blocks go-online toggle when profile is PENDING', async () => {
    vi.spyOn(providerApi, 'getMyProviderProfileApi').mockResolvedValue({
      ...BASE_PROFILE,
      approvalStatus: 'PENDING',
      isActive: false,
    });
    vi.spyOn(providerApi, 'getIncomingOffersApi').mockResolvedValue([]);
    vi.spyOn(providerApi, 'getAcceptedOffersApi').mockResolvedValue([]);

    renderProviderHome();

    const toggle = await screen.findByRole('switch', { name: 'Bật tắt nhận đơn' });
    expect(toggle).toBeDisabled();
    expect(toggle).toHaveAttribute('aria-checked', 'false');
  });

  it('shows stale GPS warning while online and keeps ACCEPTED offers visible even if PENDING expiresAt is in the past', async () => {
    useProviderGpsStore.setState({
      tracking: true,
      syncing: false,
      health: 'stale',
      lastSampleAtMs: Date.now() - 180_000,
      lastSyncedAtMs: Date.now() - 180_000,
      accuracyM: 22,
      serverStale: true,
      lastUpdatedFlag: true,
      errorMessage: null,
      isStale: true,
    });

    vi.spyOn(providerApi, 'getMyProviderProfileApi').mockResolvedValue(BASE_PROFILE);

    const pendingOffer: IncomingOffer = {
      offerId: 'off-pending-1',
      bookingId: 'bk-1',
      status: 'PENDING',
      problemDescription: 'Bể bánh trước',
      address: '227 Nguyễn Văn Cừ',
      latitude: 10.7629,
      longitude: 106.6821,
      vehicleBrand: 'Honda',
      vehicleModel: 'Vision',
      vehicleLicensePlate: '59A1-12345',
      media: null,
      distanceM: 1350,
      routeDurationSeconds: 300,
      sentAt: new Date(Date.now() - 20_000).toISOString(),
      expiresAt: new Date(Date.now() + 90_000).toISOString(),
      estimatedMin: null,
      estimatedMax: null,
      estimatedArrivalMinutes: null,
      note: null,
    };

    const acceptedOfferWithOldPendingExpiry: IncomingOffer = {
      offerId: 'off-acc-1',
      bookingId: 'bk-2',
      status: 'ACCEPTED',
      problemDescription: 'Đứt dây curoa',
      address: 'Quận 1',
      latitude: 10.77,
      longitude: 106.7,
      vehicleBrand: 'Yamaha',
      vehicleModel: 'NVX',
      vehicleLicensePlate: null,
      media: null,
      distanceM: 2100,
      routeDurationSeconds: 420,
      sentAt: new Date(Date.now() - 600_000).toISOString(),
      // Old PENDING expiry must NEVER hide an ACCEPTED offer
      expiresAt: new Date(Date.now() - 300_000).toISOString(),
      estimatedMin: 180000,
      estimatedMax: 320000,
      estimatedArrivalMinutes: 14,
      note: 'Có phụ tùng',
    };

    vi.spyOn(providerApi, 'getIncomingOffersApi').mockResolvedValue([pendingOffer]);
    vi.spyOn(providerApi, 'getAcceptedOffersApi').mockResolvedValue([
      acceptedOfferWithOldPendingExpiry,
    ]);

    renderProviderHome();

    expect(await screen.findByText(/GPS đã quá 120 giây chưa có mẫu mới/i)).toBeInTheDocument();
    expect(screen.getByText('Honda Vision')).toBeInTheDocument();
    expect(screen.getByText('1.4 km')).toBeInTheDocument();
    expect(screen.getByText('~5 phút')).toBeInTheDocument();

    expect(screen.getByText('Yamaha NVX')).toBeInTheDocument();
    expect(screen.getByText('Chờ khách chọn')).toBeInTheDocument();
  });
});
