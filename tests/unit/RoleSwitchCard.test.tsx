import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/errorHandler';
import { RoleSwitchCard } from '@/features/auth/components/RoleSwitchCard';
import * as sessionManager from '@/features/auth/services/sessionManager';
import { useAuthStore } from '@/stores/authStore';

const mockNavigate = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

describe('RoleSwitchCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.getState().clearSession();
  });

  it('hides switch button when customer does not have PROVIDER role and renders nothing for ADMIN', () => {
    useAuthStore.getState().setSession('tok', {
      id: 'u-1',
      fullName: 'Cust Only',
      email: 'cust@motofix.test',
      roles: ['CUSTOMER'],
      currentRole: 'CUSTOMER',
      gender: null,
    });

    const { rerender } = render(
      <MemoryRouter>
        <RoleSwitchCard />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('button')).not.toBeInTheDocument();

    act(() => {
      useAuthStore.getState().setSession('tok', {
        id: 'u-2',
        fullName: 'Admin',
        email: 'admin@motofix.test',
        roles: ['ADMIN'],
        currentRole: 'ADMIN',
        gender: null,
      });
    });
    rerender(
      <MemoryRouter>
        <RoleSwitchCard />
      </MemoryRouter>,
    );
    expect(screen.queryByText(/Chế độ/i)).not.toBeInTheDocument();
  });

  it('switches eligible dual-role user and preserves session on 409 conflict', async () => {
    const user = userEvent.setup();
    useAuthStore.getState().setSession('tok', {
      id: 'u-3',
      fullName: 'Dual User',
      email: 'dual@motofix.test',
      roles: ['CUSTOMER', 'PROVIDER'],
      currentRole: 'CUSTOMER',
      gender: null,
    });

    const switchSpy = vi
      .spyOn(sessionManager, 'performSwitchRole')
      .mockRejectedValueOnce(
        new ApiError({
          status: 409,
          message: 'Không thể chuyển vai trò khi đang có đơn cứu hộ chưa hoàn tất',
          bookingId: 'b-1',
          bookingStatus: 'SEARCHING',
        }),
      )
      .mockResolvedValueOnce({
        currentRole: 'PROVIDER',
        token: 'new-provider-tok',
        message: 'Chuyển vai trò thành công',
      });

    render(
      <MemoryRouter>
        <RoleSwitchCard />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: /Sang chế độ Thợ/i }));
    expect(
      await screen.findByText('Không thể chuyển vai trò khi đang có đơn cứu hộ chưa hoàn tất'),
    ).toBeInTheDocument();
    expect(useAuthStore.getState().status).toBe('authenticated');

    await user.click(screen.getByRole('button', { name: /Sang chế độ Thợ/i }));
    await waitFor(() => {
      expect(switchSpy).toHaveBeenCalledWith('PROVIDER');
      expect(mockNavigate).toHaveBeenCalledWith('/provider', { replace: true });
    });
  });
});
