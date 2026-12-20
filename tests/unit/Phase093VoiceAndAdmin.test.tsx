import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProtectedRoute } from '@/app/guards/ProtectedRoute';
import * as adminApi from '@/features/admin/api/adminApi';
import { AdminBookingsPage } from '@/features/admin/pages/AdminBookingsPage';
import { AdminDashboardPage } from '@/features/admin/pages/AdminDashboardPage';
import { AdminUsersPage } from '@/features/admin/pages/AdminUsersPage';
import * as voiceApi from '@/features/voice/api/voiceApi';
import { VoiceCallOverlay } from '@/features/voice/components/VoiceCallOverlay';
import { useVoiceCall } from '@/features/voice/context/VoiceCallProvider';
import { useVoiceCallStore } from '@/features/voice/stores/voiceCallStore';
import { useAuthStore } from '@/stores/authStore';
import type { VoiceCallResponse } from '@/types/voice';

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Phase 09.3 — Voice Call & Admin Enhancement (Web)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.getState().setSession('admin-tok', {
      id: 'admin-1',
      fullName: 'Admin',
      email: 'admin@motofix.test',
      roles: ['ADMIN'],
      currentRole: 'ADMIN',
      gender: null,
    });
  });

  it('VoiceCallOverlay renders audio-only controls without camera/video buttons', () => {
    const call: VoiceCallResponse = {
      id: 'call-1',
      bookingId: 'bk-1',
      streamCallType: 'audio_call',
      streamCallId: 'motofix_call-1',
      callerId: 'u1',
      callerName: 'Khách A',
      callerRole: 'CUSTOMER',
      calleeId: 'u2',
      calleeName: 'Thợ B',
      calleeRole: 'PROVIDER',
      status: 'ACTIVE',
      startedAt: '2026-12-20T05:00:00Z',
      answeredAt: '2026-12-20T05:00:05Z',
    };
    const onToggleMute = vi.fn();
    const onHangup = vi.fn();

    render(
      <VoiceCallOverlay
        call={call}
        isIncoming={false}
        isMuted={false}
        isConnecting={false}
        isReconnecting={false}
        elapsedSeconds={65}
        errorMessage={null}
        counterpartName="Thợ B"
        onAccept={vi.fn()}
        onReject={vi.fn()}
        onHangup={onHangup}
        onToggleMute={onToggleMute}
      />,
    );

    expect(screen.getByText('Thợ B')).toBeInTheDocument();
    expect(screen.getByText('01:05')).toBeInTheDocument();
    expect(screen.queryByText(/camera/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/video/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('voice-call-mute-btn'));
    expect(onToggleMute).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('voice-call-hangup-btn'));
    expect(onHangup).toHaveBeenCalledTimes(1);
  });

  it('AdminDashboardPage renders real KPI cards and daily bookings chart', async () => {
    vi.spyOn(adminApi, 'getAdminDashboardApi').mockResolvedValue({
      days: 14,
      totalCustomers: 12,
      totalProviders: 8,
      approvedProviders: 5,
      pendingProviders: 2,
      rejectedProviders: 1,
      onlineProviders: 3,
      availableProviders: 2,
      totalBookings: 20,
      activeBookings: 2,
      completedBookings: 15,
      cancelledBookings: 3,
      successRatePercent: 83.3,
      successRateFormula: 'Hoàn thành / (Hoàn thành + Đã hủy)',
      dailyBookings: [
        { date: '2026-12-19', total: 4, completed: 3, cancelled: 1, active: 0 },
        { date: '2026-12-20', total: 6, completed: 5, cancelled: 0, active: 1 },
      ],
    });
    vi.spyOn(adminApi, 'getPendingProvidersApi').mockResolvedValue({
      content: [],
      page: 0,
      size: 5,
      totalElements: 0,
      totalPages: 0,
      first: true,
      last: true,
    });

    renderWithQuery(<AdminDashboardPage />);

    expect(await screen.findByText('83.3%')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.getByText('20')).toBeInTheDocument();
  });

  it('AdminUsersPage lists users and exposes lock action without delete/password options', async () => {
    vi.spyOn(adminApi, 'getAdminUsersApi').mockResolvedValue({
      content: [
        {
          id: 'u-cust-1',
          fullName: 'Nguyễn Văn Khách',
          email: 'khach@test.local',
          phone: '0901234567',
          roles: ['CUSTOMER'],
          status: 'active',
          createdAt: '2026-12-01T00:00:00Z',
        },
      ],
      page: 0,
      size: 10,
      totalElements: 1,
      totalPages: 1,
      first: true,
      last: true,
    });

    renderWithQuery(<AdminUsersPage />);

    expect((await screen.findAllByText('Nguyễn Văn Khách')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /xóa tài khoản/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /đổi mật khẩu/i })).not.toBeInTheDocument();
  });

  it('ProtectedRoute provides VoiceCallProvider to Customer booking routes and shows incoming overlay without chat open', async () => {
    useVoiceCallStore.getState().reset();
    useAuthStore.getState().setSession('cust-tok', {
      id: 'cust-1',
      fullName: 'Khách Test',
      email: 'cust@motofix.test',
      roles: ['CUSTOMER'],
      currentRole: 'CUSTOMER',
      gender: null,
    });
    vi.spyOn(voiceApi, 'getVoiceConfigApi').mockResolvedValue({
      enabled: true,
      apiKey: 'stream-test-key',
      callType: 'audio_call',
      ringTimeoutSeconds: 45,
    });

    const incomingCall: VoiceCallResponse = {
      id: 'call-in-94',
      bookingId: 'bk-94',
      streamCallType: 'audio_call',
      streamCallId: 'booking-94',
      callerId: 'prov-1',
      callerName: 'Thợ Minh',
      callerRole: 'PROVIDER',
      calleeId: 'cust-1',
      calleeName: 'Khách Test',
      calleeRole: 'CUSTOMER',
      status: 'RINGING',
      startedAt: '2026-12-20T07:00:00Z',
    };

    function CustomerProbe() {
      const { voiceEnabled, handleIncomingEvent } = useVoiceCall();
      return (
        <div>
          <span data-testid="voice-enabled">{String(voiceEnabled)}</span>
          <button type="button" onClick={() => handleIncomingEvent(incomingCall)}>
            Trigger Incoming
          </button>
        </div>
      );
    }

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/customer/bookings/bk-94']}>
          <Routes>
            <Route element={<ProtectedRoute />}>
              <Route path="/customer/bookings/:bookingId" element={<CustomerProbe />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByTestId('voice-enabled')).toHaveTextContent('true');
    fireEvent.click(screen.getByRole('button', { name: 'Trigger Incoming' }));
    expect(await screen.findByTestId('voice-call-overlay')).toBeInTheDocument();
    expect(screen.getByText('Thợ Minh')).toBeInTheDocument();
    expect(screen.getByTestId('voice-call-accept-btn')).toBeInTheDocument();
    useVoiceCallStore.getState().reset();
  });

  it('AdminBookingsPage paginates to page 1 and displays new rows', async () => {
    const spy = vi.spyOn(adminApi, 'getAdminBookingsApi').mockImplementation(async (params) => ({
      content: [
        {
          id: params.page === 1 ? 'bk-page-1' : 'bk-page-0',
          shortCode: params.page === 1 ? '#PAGE1BK' : '#PAGE0BK',
          status: 'COMPLETED',
          createdAt: '2026-12-20T05:00:00Z',
          updatedAt: '2026-12-20T05:10:00Z',
          completedAt: '2026-12-20T05:10:00Z',
          address: 'HCM',
          vehicleBrand: 'Honda',
          vehicleModel: 'Wave',
          vehicleLicensePlate: '59X1-0001',
          customerId: 'c1',
          customerName: params.page === 1 ? 'Khách Trang 2' : 'Khách Trang 1',
          customerPhone: '0900000001',
          providerId: 'p1',
          providerBusinessName: 'Tiệm A',
          paymentMethod: 'CASH',
          finalAmount: 100000,
          rating: 5,
        },
      ],
      page: params.page ?? 0,
      size: params.size ?? 10,
      totalElements: 20,
      totalPages: 2,
      first: (params.page ?? 0) === 0,
      last: (params.page ?? 0) === 1,
    }));

    renderWithQuery(<AdminBookingsPage />);

    expect((await screen.findAllByText('#PAGE0BK')).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Sau' }));
    expect((await screen.findAllByText('#PAGE1BK')).length).toBeGreaterThan(0);
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ page: 1 }), expect.anything());
  });
});
