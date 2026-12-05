import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { GuestRoute } from '@/app/guards/GuestRoute';
import { ProtectedRoute } from '@/app/guards/ProtectedRoute';
import { RoleRoute } from '@/app/guards/RoleRoute';
import { RootRedirect } from '@/app/guards/RootRedirect';
import { useAuthStore } from '@/stores/authStore';

describe('Route Guards', () => {
  beforeEach(() => {
    useAuthStore.getState().clearSession();
  });

  it('shows loading state while bootstrapping without flashing login redirect', () => {
    useAuthStore.getState().setStatus('bootstrapping');
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<RootRedirect />} />
          <Route path="/login" element={<div>LOGIN_PAGE</div>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('Đang kiểm tra phiên đăng nhập...')).toBeInTheDocument();
    expect(screen.queryByText('LOGIN_PAGE')).not.toBeInTheDocument();
  });

  it('redirects unauthenticated users from / and protected routes to /login', () => {
    render(
      <MemoryRouter initialEntries={['/customer']}>
        <Routes>
          <Route path="/" element={<RootRedirect />} />
          <Route path="/login" element={<div>LOGIN_PAGE</div>} />
          <Route element={<ProtectedRoute />}>
            <Route path="/customer" element={<div>CUSTOMER_HOME</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('LOGIN_PAGE')).toBeInTheDocument();
  });

  it('redirects authenticated users away from /login and enforces role boundaries', () => {
    useAuthStore.getState().setSession('tok-1', {
      id: 'u-1',
      fullName: 'Customer One',
      email: 'cust@motofix.vn',
      roles: ['CUSTOMER'],
      currentRole: 'CUSTOMER',
      gender: null,
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route element={<GuestRoute />}>
            <Route path="/login" element={<div>LOGIN_PAGE</div>} />
          </Route>
          <Route path="/customer" element={<div>CUSTOMER_HOME</div>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('CUSTOMER_HOME')).toBeInTheDocument();
    unmount();

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route path="/forbidden" element={<div>FORBIDDEN_403</div>} />
          <Route element={<ProtectedRoute />}>
            <Route element={<RoleRoute allowedRoles={['ADMIN']} />}>
              <Route path="/admin" element={<div>ADMIN_HOME</div>} />
            </Route>
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('FORBIDDEN_403')).toBeInTheDocument();
  });

  it('redirects to new role home instead of /forbidden while updateRoleSession is pending navigation', () => {
    useAuthStore.getState().setSession('tok-1', {
      id: 'u-dual',
      fullName: 'Dual User',
      email: 'dual@motofix.vn',
      roles: ['CUSTOMER', 'PROVIDER'],
      currentRole: 'PROVIDER',
      gender: null,
    });

    useAuthStore.getState().updateRoleSession('tok-2', 'CUSTOMER');
    expect(useAuthStore.getState().pendingRoleRedirect).toBe('CUSTOMER');

    render(
      <MemoryRouter initialEntries={['/provider/account']}>
        <Routes>
          <Route path="/forbidden" element={<div>FORBIDDEN_403</div>} />
          <Route path="/customer" element={<div>CUSTOMER_HOME</div>} />
          <Route element={<ProtectedRoute />}>
            <Route element={<RoleRoute allowedRoles={['PROVIDER']} />}>
              <Route path="/provider/account" element={<div>PROVIDER_ACCOUNT</div>} />
            </Route>
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('CUSTOMER_HOME')).toBeInTheDocument();
    expect(screen.queryByText('FORBIDDEN_403')).not.toBeInTheDocument();
  });
});
