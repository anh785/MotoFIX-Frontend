import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/errorHandler';
import * as authApi from '@/features/auth/api/authApi';
import { ForgotPasswordPage } from '@/features/auth/pages/ForgotPasswordPage';
import { ResetPasswordPage } from '@/features/auth/pages/ResetPasswordPage';

const mockNavigate = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

describe('ForgotPasswordPage & ResetPasswordPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('submits forgot password email and redirects to /reset-password', async () => {
    const user = userEvent.setup();
    const forgotSpy = vi
      .spyOn(authApi, 'forgotPasswordApi')
      .mockRejectedValueOnce(
        new ApiError({
          status: 400,
          message: 'Hệ thống gửi mã đang bận. Vui lòng thử lại sau ít phút.',
        }),
      )
      .mockResolvedValueOnce({
        message: 'Nếu email đủ điều kiện, MotoFix sẽ gửi mã OTP.',
      });

    render(
      <MemoryRouter>
        <ForgotPasswordPage />
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText(/Email tài khoản/i), 'user@motofix.test');
    await user.click(screen.getByRole('button', { name: 'Gửi yêu cầu đặt lại mật khẩu' }));
    expect(
      await screen.findByText('Hệ thống gửi mã đang bận. Vui lòng thử lại sau ít phút.'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Gửi yêu cầu đặt lại mật khẩu' }));
    await waitFor(() => {
      expect(forgotSpy).toHaveBeenLastCalledWith({ email: 'user@motofix.test' });
      expect(mockNavigate).toHaveBeenCalledWith('/reset-password', {
        state: { email: 'user@motofix.test' },
      });
    });
  });

  it('validates reset password token form (min 8 chars) and handles backend errors', async () => {
    const user = userEvent.setup();
    const resetSpy = vi
      .spyOn(authApi, 'resetPasswordWithTokenApi')
      .mockRejectedValueOnce(
        new ApiError({
          status: 400,
          message: 'Mã đặt lại mật khẩu không đúng hoặc đã hết hiệu lực.',
        }),
      )
      .mockResolvedValueOnce({ message: 'Password has been reset successfully' });

    render(
      <MemoryRouter
        initialEntries={[{ pathname: '/reset-password', state: { email: 'user@motofix.test' } }]}
      >
        <ResetPasswordPage />
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText(/Mã đặt lại mật khẩu/i), '012345');
    await user.type(screen.getByLabelText(/^Mật khẩu mới/i), 'short');
    await user.type(screen.getByLabelText(/Xác nhận mật khẩu mới/i), 'short');
    await user.click(screen.getByRole('button', { name: 'Xác nhận đặt lại mật khẩu' }));
    expect(await screen.findByText('Mật khẩu mới phải có từ 8 đến 100 ký tự')).toBeInTheDocument();

    await user.clear(screen.getByLabelText(/^Mật khẩu mới/i));
    await user.clear(screen.getByLabelText(/Xác nhận mật khẩu mới/i));
    await user.type(screen.getByLabelText(/^Mật khẩu mới/i), 'NewPassword123@');
    await user.type(screen.getByLabelText(/Xác nhận mật khẩu mới/i), 'NewPassword123@');

    await user.click(screen.getByRole('button', { name: 'Xác nhận đặt lại mật khẩu' }));
    expect(
      await screen.findByText('Mã đặt lại mật khẩu không đúng hoặc đã hết hiệu lực.'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Xác nhận đặt lại mật khẩu' }));
    await waitFor(() => {
      expect(resetSpy).toHaveBeenCalledTimes(2);
      expect(mockNavigate).toHaveBeenCalledWith('/login', {
        replace: true,
        state: { registeredEmail: 'user@motofix.test' },
      });
    });
  });
});
