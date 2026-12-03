import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/errorHandler';
import * as authApi from '@/features/auth/api/authApi';
import { RegisterPage } from '@/features/auth/pages/RegisterPage';

const mockNavigate = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

describe('RegisterPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('validates required fields, password length >= 8, and password confirmation match', async () => {
    const user = userEvent.setup();
    const regSpy = vi.spyOn(authApi, 'registerApi');

    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: 'Đăng ký tài khoản' }));
    expect(await screen.findByText('Vui lòng nhập họ và tên')).toBeInTheDocument();
    expect(await screen.findByText('Vui lòng nhập email')).toBeInTheDocument();
    expect(await screen.findByText('Vui lòng nhập số điện thoại')).toBeInTheDocument();
    expect(regSpy).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/Họ và tên/i), 'Nguyen Van B');
    await user.type(screen.getByLabelText(/Email/i), 'b@motofix.test');
    await user.type(screen.getByLabelText(/Số điện thoại/i), '0901234567');
    await user.type(screen.getByLabelText(/^Mật khẩu/i), 'short7');
    await user.type(screen.getByLabelText(/Xác nhận mật khẩu/i), 'different');
    await user.click(screen.getByRole('button', { name: 'Đăng ký tài khoản' }));

    expect(await screen.findByText('Mật khẩu phải có từ 8 đến 100 ký tự')).toBeInTheDocument();
    expect(await screen.findByText('Mật khẩu xác nhận không khớp')).toBeInTheDocument();
    expect(regSpy).not.toHaveBeenCalled();
  });

  it('shows backend duplicate error and navigates to /login on success without confirmPassword in payload', async () => {
    const user = userEvent.setup();
    const regSpy = vi
      .spyOn(authApi, 'registerApi')
      .mockRejectedValueOnce(
        new ApiError({
          status: 400,
          message: 'Email này đã được đăng ký. Vui lòng sử dụng email khác.',
        }),
      )
      .mockResolvedValueOnce({
        id: 'u-1',
        fullName: 'Nguyen Van B',
        email: 'b@motofix.test',
        phone: '0901234567',
        roles: ['CUSTOMER'],
        status: 'active',
      });

    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText(/Họ và tên/i), 'Nguyen Van B');
    await user.type(screen.getByLabelText(/Email/i), 'b@motofix.test');
    await user.type(screen.getByLabelText(/Số điện thoại/i), '0901234567');
    await user.type(screen.getByLabelText(/^Mật khẩu/i), 'Password123@');
    await user.type(screen.getByLabelText(/Xác nhận mật khẩu/i), 'Password123@');

    await user.click(screen.getByRole('button', { name: 'Đăng ký tài khoản' }));
    expect(
      await screen.findByText('Email này đã được đăng ký. Vui lòng sử dụng email khác.'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Đăng ký tài khoản' }));
    await waitFor(() => {
      expect(regSpy).toHaveBeenLastCalledWith({
        fullName: 'Nguyen Van B',
        email: 'b@motofix.test',
        phone: '0901234567',
        password: 'Password123@',
      });
      expect(mockNavigate).toHaveBeenCalledWith('/login', {
        replace: true,
        state: { registeredEmail: 'b@motofix.test' },
      });
    });
  });
});
