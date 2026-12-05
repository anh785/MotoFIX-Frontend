import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { formatLocalDateIso } from '@/features/bookings/utils/phase08Utils';
import * as providerApi from '@/features/provider/api/providerApi';
import { ProviderRevenuePage } from '@/features/provider/pages/ProviderRevenuePage';
import { useAuthStore } from '@/stores/authStore';

function renderRevenuePage(initialUrl = '/provider/revenue') {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialUrl]}>
        <Routes>
          <Route path="/provider/revenue" element={<ProviderRevenuePage />} />
          <Route path="/provider/bookings/:bookingId" element={<div>Job Detail</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('ProviderRevenuePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.getState().setSession('tok-prov', {
      id: 'prov-user-1',
      fullName: 'Thợ Test',
      email: 'prov@example.com',
      roles: ['PROVIDER'],
      currentRole: 'PROVIDER',
      gender: null,
    });
  });

  it('loads revenue for today and updates on date change using Backend totals', async () => {
    const today = formatLocalDateIso();
    const revSpy = vi
      .spyOn(providerApi, 'getProviderRevenueApi')
      .mockImplementation(async (date) => {
        if (date === '2026-12-01') {
          return {
            date: '2026-12-01',
            totalRevenue: 0,
            totalBookings: 0,
            bookings: [],
          };
        }
        return {
          date: today,
          totalRevenue: 320_000,
          totalBookings: 1,
          bookings: [
            {
              id: 'bk-rev-123',
              status: 'COMPLETED',
              problemDescription: 'Thay bình',
              address: 'Q5',
              latitude: 10.76,
              longitude: 106.68,
              vehicleBrand: 'Honda',
              vehicleModel: 'SH 150i',
              vehicleLicensePlate: '59A1-99999',
              media: null,
              createdAt: `${today}T09:00:00`,
              updatedAt: `${today}T10:00:00`,
              completedAt: `${today}T10:00:00`,
              reviewDeadline: null,
              isReviewed: false,
              customerId: 'cust-1',
              providerId: 'prov-1',
              paymentMethod: 'BANK_TRANSFER',
              totalAmount: 320_000,
              searchRound: 1,
              totalProviders: 1,
              searchRadiusKm: 3,
              lastSearchAt: null,
              nextSearchAvailableAt: null,
              canSearchAgain: false,
            },
          ],
        };
      });

    renderRevenuePage();

    expect(await screen.findByText('320.000 đ')).toBeInTheDocument();
    expect(screen.getByText('+320.000 đ')).toBeInTheDocument();
    expect(screen.getByText(/1 đơn đã thanh toán/)).toBeInTheDocument();
    expect(screen.getByText(/Honda SH 150i/)).toBeInTheDocument();
    expect(screen.getByText(/Chuyển khoản/)).toBeInTheDocument();

    const dateInput = screen.getByLabelText('Chọn ngày doanh thu');
    fireEvent.change(dateInput, { target: { value: '2026-12-01' } });

    await waitFor(() => {
      expect(revSpy).toHaveBeenCalledWith('2026-12-01', expect.anything());
    });
    expect(await screen.findByText('Không có giao dịch')).toBeInTheDocument();
  });

  it('displays API error state with retry', async () => {
    vi.spyOn(providerApi, 'getProviderRevenueApi').mockRejectedValue({
      isAxiosError: true,
      response: { status: 500, data: { message: 'Server error' } },
    });

    renderRevenuePage();
    expect(await screen.findByText('Không thể tải dữ liệu doanh thu')).toBeInTheDocument();
  });
});
