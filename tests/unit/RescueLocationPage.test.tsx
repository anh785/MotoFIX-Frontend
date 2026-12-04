import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as bookingApi from '@/features/bookings/api/bookingApi';
import { RescueLocationPage } from '@/features/bookings/pages/RescueLocationPage';
import { useRescueDraftStore } from '@/features/bookings/stores/rescueDraftStore';
import * as geocoding from '@/services/mapboxGeocoding';
import { useAuthStore } from '@/stores/authStore';

vi.mock('@/components/map/MotoFixMap', () => ({
  MotoFixMap: ({
    onSelectCoordinate,
  }: {
    onSelectCoordinate?: (c: { latitude: number; longitude: number }) => void;
  }) => (
    <button
      type="button"
      onClick={() => onSelectCoordinate?.({ latitude: 10.77, longitude: 106.69 })}
    >
      MockMapPick
    </button>
  ),
}));

function renderLocationPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <RescueLocationPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('RescueLocationPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useRescueDraftStore.getState().clearDraft();
    useAuthStore.getState().setSession('tok-1', {
      id: 'u-1',
      fullName: 'Khách hàng Test',
      email: 'cust@motofix.test',
      roles: ['CUSTOMER'],
      currentRole: 'CUSTOMER',
      gender: null,
    });
    vi.spyOn(bookingApi, 'getActiveBookingApi').mockResolvedValue(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('requires confirmed address + coordinate, clears confirmation on edit, and handles GPS errors gracefully', async () => {
    const user = userEvent.setup();

    vi.spyOn(geocoding, 'forwardGeocode').mockResolvedValue([
      {
        id: 'r-1',
        placeName: '227 Nguyễn Văn Cừ',
        context: 'Quận 5, TP. Hồ Chí Minh',
        address: '227 Nguyễn Văn Cừ, Quận 5, TP. Hồ Chí Minh',
        latitude: 10.7626,
        longitude: 106.6821,
      },
    ]);

    renderLocationPage();

    const continueBtn = await screen.findByRole('button', { name: /Tiếp tục/i });
    expect(continueBtn).toBeDisabled();

    // Search and select an address
    const addressInput = screen.getByLabelText('Địa điểm cứu hộ');
    await user.type(addressInput, '227 Nguyễn Văn Cừ');

    const option = await screen.findByRole('option');
    await user.click(option);

    expect(screen.getByText('Đã xác nhận vị trí cứu hộ')).toBeInTheDocument();
    expect(continueBtn).toBeEnabled();

    // Editing address text clears prior confirmation so address/coords cannot mismatch
    await user.type(addressInput, ' abc');
    expect(continueBtn).toBeDisabled();

    // Simulate GPS permission denied while keeping manual entry working
    vi.stubGlobal('navigator', {
      ...navigator,
      geolocation: {
        getCurrentPosition: (_ok: PositionCallback, err?: PositionErrorCallback) => {
          err?.({
            code: 1,
            PERMISSION_DENIED: 1,
            POSITION_UNAVAILABLE: 2,
            TIMEOUT: 3,
            message: 'User denied Geolocation',
          } as GeolocationPositionError);
        },
      },
    });

    await user.click(screen.getByRole('button', { name: /Vị trí hiện tại/i }));
    expect(await screen.findByText(/Bạn đã từ chối quyền truy cập GPS/i)).toBeInTheDocument();
  });

  it('ignores stale reverseGeocode responses when a newer coordinate is picked', async () => {
    let resolveFirst!: (val: geocoding.GeocodingResult | null) => void;
    let resolveSecond!: (val: geocoding.GeocodingResult | null) => void;

    vi.spyOn(geocoding, 'reverseGeocode')
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve;
          }),
      );

    renderLocationPage();

    const mapBtn = await screen.findByRole('button', { name: 'MockMapPick' });
    fireEvent.click(mapBtn);
    fireEvent.click(mapBtn);

    resolveSecond({
      id: 'new',
      placeName: 'Địa chỉ mới',
      context: 'Quận 1',
      address: 'Địa chỉ mới, Quận 1, TP. Hồ Chí Minh',
      latitude: 10.77,
      longitude: 106.69,
    });

    expect(await screen.findByText('Địa chỉ mới, Quận 1, TP. Hồ Chí Minh')).toBeInTheDocument();

    // Late stale resolution must NOT overwrite newer confirmed address
    resolveFirst({
      id: 'stale',
      placeName: 'Địa chỉ cũ',
      context: 'Quận 3',
      address: 'Địa chỉ cũ, Quận 3, TP. Hồ Chí Minh',
      latitude: 10.77,
      longitude: 106.69,
    });

    await waitFor(() => {
      expect(screen.getByText('Địa chỉ mới, Quận 1, TP. Hồ Chí Minh')).toBeInTheDocument();
      expect(screen.queryByText('Địa chỉ cũ, Quận 3, TP. Hồ Chí Minh')).not.toBeInTheDocument();
    });
  });
});
