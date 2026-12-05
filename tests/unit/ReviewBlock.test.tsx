import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as bookingApi from '@/features/bookings/api/bookingApi';
import { ReviewBlock } from '@/features/bookings/components/ReviewBlock';
import { useAuthStore } from '@/stores/authStore';
import type { ActiveBooking } from '@/types/booking';

const COMPLETED_BOOKING: ActiveBooking = {
  id: 'booking-rev-1',
  status: 'COMPLETED',
  problemDescription: 'Thay bugi',
  address: '227 Nguyễn Văn Cừ',
  latitude: 10.76,
  longitude: 106.68,
  vehicleBrand: 'Honda',
  vehicleModel: 'Air Blade',
  vehicleLicensePlate: '59A1-12345',
  media: null,
  createdAt: '2026-12-05T08:00:00',
  updatedAt: '2026-12-05T08:30:00',
  completedAt: '2026-12-05T08:30:00',
  reviewDeadline: '2099-12-12T08:30:00',
  isReviewed: false,
  customerId: 'cust-1',
  providerId: 'prov-1',
  paymentMethod: 'CASH',
  totalAmount: 250_000,
  searchRound: 1,
  totalProviders: 1,
  searchRadiusKm: 3,
  lastSearchAt: null,
  nextSearchAvailableAt: null,
  canSearchAgain: false,
};

function renderReviewBlock(booking: ActiveBooking, onRefetch = vi.fn()) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return {
    onRefetch,
    ...render(
      <QueryClientProvider client={qc}>
        <ReviewBlock booking={booking} onRefetchBooking={onRefetch} />
      </QueryClientProvider>,
    ),
  };
}

describe('ReviewBlock', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.getState().setSession('tok-1', {
      id: 'cust-1',
      fullName: 'Khách',
      email: 'cust@example.com',
      roles: ['CUSTOMER'],
      currentRole: 'CUSTOMER',
      gender: null,
    });
  });

  it('validates 1-5 rating, supports keyboard arrows, and submits real payload once', async () => {
    const user = userEvent.setup();
    const reviewSpy = vi.spyOn(bookingApi, 'createBookingReviewApi').mockResolvedValue({
      id: 'rev-1',
      bookingId: 'booking-rev-1',
      providerId: 'prov-1',
      rating: 4,
      comment: 'Thợ sửa nhanh',
      customerName: 'Khách',
      createdAt: '2026-12-05T08:35:00',
    });

    renderReviewBlock(COMPLETED_BOOKING);

    await user.click(screen.getByRole('button', { name: 'Gửi đánh giá' }));
    expect(screen.getByText(/Vui lòng chọn điểm đánh giá từ 1 đến 5 sao/i)).toBeInTheDocument();
    expect(reviewSpy).not.toHaveBeenCalled();

    const star3 = screen.getByRole('button', { name: '3 sao' });
    await user.click(star3);
    fireEvent.keyDown(star3, { key: 'ArrowRight' });

    await user.type(screen.getByLabelText(/Nhận xét/i), '  Thợ sửa nhanh  ');
    await user.click(screen.getByRole('button', { name: 'Gửi đánh giá' }));

    await waitFor(() => {
      expect(reviewSpy).toHaveBeenCalledTimes(1);
      expect(reviewSpy).toHaveBeenCalledWith('booking-rev-1', {
        rating: 4,
        comment: 'Thợ sửa nhanh',
      });
    });

    expect(
      await screen.findByText(/Cảm ơn bạn đã gửi đánh giá cho thợ sửa xe/i),
    ).toBeInTheDocument();
  });

  it('renders already-reviewed and expired states properly and reconciles on 409', async () => {
    const user = userEvent.setup();
    const { rerender, onRefetch } = renderReviewBlock({ ...COMPLETED_BOOKING, isReviewed: true });
    expect(screen.getByText(/Cảm ơn bạn đã gửi đánh giá/i)).toBeInTheDocument();

    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    rerender(
      <QueryClientProvider client={qc}>
        <ReviewBlock
          booking={{ ...COMPLETED_BOOKING, reviewDeadline: '2020-01-01T00:00:00' }}
          onRefetchBooking={onRefetch}
        />
      </QueryClientProvider>,
    );
    expect(screen.getByText(/Đơn này đã hết hạn đánh giá/i)).toBeInTheDocument();

    const spy409 = vi.spyOn(bookingApi, 'createBookingReviewApi').mockRejectedValue({
      isAxiosError: true,
      response: { status: 409, data: { message: 'This booking has already been reviewed' } },
    });

    renderReviewBlock(COMPLETED_BOOKING, onRefetch);
    await user.click(screen.getByRole('button', { name: '5 sao' }));
    await user.click(screen.getByRole('button', { name: 'Gửi đánh giá' }));

    await waitFor(() => {
      expect(spy409).toHaveBeenCalledTimes(1);
      expect(onRefetch).toHaveBeenCalled();
    });
  });
});
