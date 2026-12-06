import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as bookingApi from '@/features/bookings/api/bookingApi';
import { CustomerBookingDetailPage } from '@/features/bookings/pages/CustomerBookingDetailPage';
import { RescueDetailsPage } from '@/features/bookings/pages/RescueDetailsPage';
import { useRescueDraftStore } from '@/features/bookings/stores/rescueDraftStore';
import * as vehicleApi from '@/features/vehicles/api/vehicleApi';
import { useAuthStore } from '@/stores/authStore';
import type { ActiveBooking } from '@/types/booking';

const CANCELLED_BOOKING: ActiveBooking = {
  id: '11111111-1111-1111-1111-111111111111',
  status: 'CANCELLED',
  problemDescription: 'Xe bị thủng lốp sau, không đề được',
  address: '227 Nguyễn Văn Cừ, Quận 5, TP.HCM',
  latitude: 10.7629,
  longitude: 106.6821,
  vehicleBrand: 'Honda',
  vehicleModel: 'Air Blade 125',
  vehicleLicensePlate: '59X1-99988',
  media: [
    { url: 'https://cdn.example.com/img1.jpg', type: 'IMAGE' },
  ],
  createdAt: '2026-12-06T03:00:00Z',
  updatedAt: '2026-12-06T03:10:00Z',
  completedAt: null,
  reviewDeadline: null,
  isReviewed: null,
  customerId: 'cust-1',
  providerId: 'prov-old-99',
  paymentMethod: null,
  totalAmount: 250000,
  searchRound: 2,
  totalProviders: 3,
  searchRadiusKm: 10,
  lastSearchAt: null,
  nextSearchAvailableAt: null,
  canSearchAgain: false,
};

describe('Rebook cancelled rescue order', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useRescueDraftStore.getState().clearDraft();
    useAuthStore.getState().setSession('tok-c1', {
      id: 'cust-1',
      fullName: 'Khách Test',
      email: 'cust@motofix.test',
      roles: ['CUSTOMER'],
      currentRole: 'CUSTOMER',
      gender: null,
    });
    vi.spyOn(bookingApi, 'getActiveBookingApi').mockResolvedValue(null);
    vi.spyOn(bookingApi, 'getBookingQuotesApi').mockResolvedValue([]);
    vi.spyOn(vehicleApi, 'getMyVehiclesApi').mockResolvedValue([]);
  });

  it('shows "Đặt lại đơn" on cancelled booking, prefills RescueDetailsPage without auto-submitting or copying old booking ID/provider', async () => {
    const createSpy = vi.spyOn(bookingApi, 'createBookingApi');
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/customer/bookings/11111111-1111-1111-1111-111111111111']}>
          <Routes>
            <Route
              path="/customer/bookings/:id"
              element={
                <CustomerBookingDetailPage
                  booking={CANCELLED_BOOKING}
                  onRefetchBooking={vi.fn()}
                  shouldPollFallback={false}
                />
              }
            />
            <Route path="/customer/rescue/details" element={<RescueDetailsPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const rebookBtn = await screen.findByRole('button', { name: 'Đặt lại đơn' });
    expect(screen.queryByRole('button', { name: 'Tạo yêu cầu mới' })).not.toBeInTheDocument();

    fireEvent.click(rebookBtn);

    // Navigated to /customer/rescue/details and prefilled fields
    expect(await screen.findByText('227 Nguyễn Văn Cừ, Quận 5, TP.HCM')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Honda')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Air Blade 125')).toBeInTheDocument();
    expect(screen.getByDisplayValue('59X1-99988')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Xe bị thủng lốp sau, không đề được')).toBeInTheDocument();

    // Must NOT auto-create a booking
    expect(createSpy).not.toHaveBeenCalled();

    // Draft store only holds safe rebook fields, never old id/status/providerId
    const draft = useRescueDraftStore.getState();
    expect(draft.confirmedLocation).toEqual({
      address: '227 Nguyễn Văn Cừ, Quận 5, TP.HCM',
      latitude: 10.7629,
      longitude: 106.6821,
    });
    expect(draft.mediaItems).toHaveLength(1);
    expect(draft.mediaItems[0].status).toBe('uploaded');
    expect(draft.mediaItems[0].uploaded?.url).toBe('https://cdn.example.com/img1.jpg');
    expect((draft as unknown as Record<string, unknown>).id).toBeUndefined();
    expect((draft as unknown as Record<string, unknown>).providerId).toBeUndefined();
  });

  it('keeps "Tạo yêu cầu mới" for COMPLETED bookings', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const completed: ActiveBooking = {
      ...CANCELLED_BOOKING,
      status: 'COMPLETED',
      completedAt: '2026-12-06T04:00:00Z',
    };

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <CustomerBookingDetailPage
            booking={completed}
            onRefetchBooking={vi.fn()}
            shouldPollFallback={false}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByRole('button', { name: 'Tạo yêu cầu mới' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Đặt lại đơn' })).not.toBeInTheDocument();
  });
});
