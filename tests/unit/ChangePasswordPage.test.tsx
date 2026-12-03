import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/errorHandler';
import { ChangePasswordPage } from '@/features/auth/pages/ChangePasswordPage';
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

describe('ChangePasswordPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.getState().setSession('tok-1', {
      id: 'u-1',
      fullName: 'Customer',
      email: 'c@motofix.test',
      roles: ['CUSTOMER'],
      currentRole: 'CUSTOMER',
      gender: null,
    });
  });

  it('enforces DTO 6-char minimum, non-matching current password, and redirects to /login on success', async () => {
    const user = userEvent.setup();
    const changeSpy = vi
      .spyOn(sessionManager, 'performChangePassword')
      .mockRejectedValueOnce(
        new ApiError({ status: 400, message: 'Mật khẩu hiện tại không chính xác.' }),
      )
      .mockResolvedValueOnce('Password reset successfully');

    render(
      <MemoryRouter>
        <ChangePasswordPage />
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText(/Mật khẩu hiện tại/i), 'OldPass123!');
    await user.type(screen.getByLabelText(/^Mật khẩu mới/i), 'OldPass123!');
    await user.type(screen.getByLabelText(/Xác nhận mật khẩu mới/i), 'OldPass123!');
    await user.click(screen.getByRole('button', { name: 'Cập nhật mật khẩu' }));
    expect(
      await screen.findByText('Mật khẩu mới không được trùng với mật khẩu hiện tại'),
    ).toBeInTheDocument();

    await user.clear(screen.getByLabelText(/^Mật khẩu mới/i));
    await user.clear(screen.getByLabelText(/Xác nhận mật khẩu mới/i));
    await user.type(screen.getByLabelText(/^Mật khẩu mới/i), '123456');
    await user.type(screen.getByLabelText(/Xác nhận mật khẩu mới/i), '123456');

    await user.click(screen.getByRole('button', { name: 'Cập nhật mật khẩu' }));
    expect(await screen.findByText('Mật khẩu hiện tại không chính xác.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cập nhật mật khẩu' }));
    await waitFor(() => {
      expect(changeSpy).toHaveBeenCalledTimes(2);
      expect(mockNavigate).toHaveBeenCalledWith('/login', { replace: true });
    });
  });
});
