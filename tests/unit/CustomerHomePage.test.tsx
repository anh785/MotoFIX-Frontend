import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/errorHandler';
import * as authApi from '@/features/auth/api/authApi';
import * as bookingApi from '@/features/bookings/api/bookingApi';
import { CustomerHomePage } from '@/features/customer/pages/CustomerHomePage';
import { useAuthStore } from '@/stores/authStore';

function renderHome() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <CustomerHomePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('CustomerHomePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.getState().setSession('tok-1', {
      id: 'u-1',
      fullName: 'Trần Minh Khôi',
      email: 'khoi@motofix.test',
      roles: ['CUSTOMER'],
      currentRole: 'CUSTOMER',
      gender: null,
    });
    vi.spyOn(authApi, 'getCurrentUserProfileApi').mockResolvedValue({
      id: 'u-1',
      fullName: 'Trần Minh Khôi',
      email: 'khoi@motofix.test',
      phone: '0901234567',
      avatarUrl: null,
      status: 'active',
      roles: ['CUSTOMER'],
      createdAt: '2026-01-01T00:00:00',
      updatedAt: '2026-01-01T00:00:00',
      gender: null,
      currentRole: 'CUSTOMER',
    });
  });

  it('renders greeting with real user name and Yêu cầu cứu hộ CTA when no active booking (204)', async () => {
    vi.spyOn(bookingApi, 'getActiveBookingApi').mockResolvedValue(null);

    renderHome();

    expect(await screen.findByText(/Chào Minh Khôi/)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Yêu cầu cứu hộ' })).toBeInTheDocument();
    expect(screen.getByText('Xẹp lốp')).toBeInTheDocument();
    expect(screen.getByText('Đề không nổ')).toBeInTheDocument();
    expect(screen.getByText('Chết máy')).toBeInTheDocument();
    expect(screen.getByText('Phanh có vấn đề')).toBeInTheDocument();
  });

  it('switches CTA to Theo dõi đơn cứu hộ when active booking exists (200)', async () => {
    vi.spyOn(bookingApi, 'getActiveBookingApi').mockResolvedValue({
      id: 'b-1',
      status: 'PROVIDER_EN_ROUTE',
      problemDescription: 'Xe chết máy không nổ',
      address: '123 Lê Lợi, Quận 1',
      latitude: 10.77,
      longitude: 106.7,
      vehicleBrand: 'Yamaha',
      vehicleModel: 'Exciter',
      vehicleLicensePlate: '59C1-999.99',
      media: null,
      createdAt: '2026-01-01T00:00:00',
      updatedAt: null,
      completedAt: null,
      reviewDeadline: null,
      isReviewed: null,
      customerId: 'u-1',
      providerId: 'p-1',
      paymentMethod: null,
      totalAmount: null,
      searchRound: 1,
      totalProviders: 1,
      searchRadiusKm: 5,
      lastSearchAt: null,
      nextSearchAvailableAt: null,
      canSearchAgain: false,
    });

    renderHome();

    expect(await screen.findByText('Đơn cứu hộ đang hoạt động')).toBeInTheDocument();
    expect(screen.getByText('Thợ đang đến')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Theo dõi đơn cứu hộ' }).length).toBeGreaterThan(
      0,
    );
    expect(screen.queryByRole('button', { name: 'Yêu cầu cứu hộ' })).not.toBeInTheDocument();
  });

  it('displays error state and never assumes no booking when /api/bookings/active fails', async () => {
    vi.spyOn(bookingApi, 'getActiveBookingApi').mockRejectedValue(
      new ApiError({ status: 0, message: 'Mất kết nối tới máy chủ.', isNetworkError: true }),
    );

    renderHome();

    expect(await screen.findByText('Không thể kiểm tra đơn cứu hộ hiện tại')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Yêu cầu cứu hộ' })).not.toBeInTheDocument();
  });
});
