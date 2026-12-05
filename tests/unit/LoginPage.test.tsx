import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/errorHandler';
import { LoginPage } from '@/features/auth/pages/LoginPage';
import * as sessionManager from '@/features/auth/services/sessionManager';

const mockNavigate = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

describe('LoginPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('validates email and password fields before submitting', async () => {
    const user = userEvent.setup();
    const loginSpy = vi.spyOn(sessionManager, 'performLogin');

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    expect(await screen.findByText('Vui lòng nhập email')).toBeInTheDocument();
    expect(await screen.findByText('Vui lòng nhập mật khẩu')).toBeInTheDocument();
    expect(loginSpy).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/Email/i), 'invalid-email');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(await screen.findByText('Định dạng email không hợp lệ')).toBeInTheDocument();
  });

  it('toggles password visibility', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    const passwordInput = screen.getByPlaceholderText('Nhập mật khẩu') as HTMLInputElement;
    expect(passwordInput.type).toBe('password');

    await user.click(screen.getByRole('button', { name: 'Hiện mật khẩu' }));
    expect(passwordInput.type).toBe('text');

    await user.click(screen.getByRole('button', { name: 'Ẩn mật khẩu' }));
    expect(passwordInput.type).toBe('password');
  });

  it('displays server error on invalid credentials and navigates to role route on success', async () => {
    const user = userEvent.setup();
    const loginSpy = vi
      .spyOn(sessionManager, 'performLogin')
      .mockRejectedValueOnce(
        new ApiError({ status: 401, message: 'Email hoặc mật khẩu không chính xác.' }),
      )
      .mockResolvedValueOnce({
        accessToken: 'jwt-123',
        tokenType: 'Bearer',
        user: {
          id: 'u-1',
          fullName: 'Nguyen Van A',
          email: 'provider@motofix.vn',
          roles: ['PROVIDER'],
          currentRole: 'PROVIDER',
          gender: null,
        },
      });

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText(/Email/i), 'provider@motofix.vn');
    await user.type(screen.getByPlaceholderText('Nhập mật khẩu'), 'wrongpass');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    expect(await screen.findByText('Email hoặc mật khẩu không chính xác.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    await waitFor(() => {
      expect(loginSpy).toHaveBeenCalledTimes(2);
      expect(mockNavigate).toHaveBeenCalledWith('/provider', { replace: true });
    });
  });

  it.each(['CUSTOMER', 'PROVIDER'])(
    'opens /admin when an Admin logs in with currentRole %s',
    async (currentRole) => {
      const user = userEvent.setup();
      vi.spyOn(sessionManager, 'performLogin').mockResolvedValueOnce({
        accessToken: 'jwt-admin',
        tokenType: 'Bearer',
        user: {
          id: 'u-admin',
          fullName: 'Test Admin',
          email: 'test@motofix.test',
          roles: ['ADMIN', 'CUSTOMER', 'PROVIDER'],
          currentRole,
          gender: null,
        },
      });

      render(
        <MemoryRouter
          initialEntries={[{ pathname: '/login', state: { from: '/admin/providers' } }]}
        >
          <LoginPage />
        </MemoryRouter>,
      );

      await user.type(screen.getByLabelText(/Email/i), 'test@motofix.test');
      await user.type(screen.getByPlaceholderText('Nhập mật khẩu'), 'test-password');
      await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));

      await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/admin', { replace: true }));
    },
  );
});
