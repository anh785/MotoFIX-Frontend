import { useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShell, type NavItem } from '@/layouts/AppShell';
import { useAuthStore } from '@/stores/authStore';

const NAV_ITEMS: NavItem[] = [
  { to: '/customer', label: 'Trang chủ', icon: <span aria-hidden="true">home</span>, end: true },
  {
    to: '/customer/bookings',
    label: 'Đơn của tôi',
    icon: <span aria-hidden="true">bookings</span>,
  },
];

let mountCount = 0;

function HomeTab() {
  useEffect(() => {
    mountCount += 1;
  }, []);
  return <div>Home Content</div>;
}

function BookingsTab() {
  useEffect(() => {
    mountCount += 1;
  }, []);
  return <div>Bookings Content</div>;
}

function renderShell(initialPath = '/customer') {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');

  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route
            element={
              <AppShell
                theme="customer"
                workspaceLabel="KHÁCH HÀNG"
                workspaceSubtitle="Cứu hộ"
                navItems={NAV_ITEMS}
                showNotifications={false}
                showRealtimeBadge={false}
              />
            }
          >
            <Route path="/customer" element={<HomeTab />} />
            <Route path="/customer/bookings" element={<BookingsTab />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

  return { invalidateSpy };
}

describe('AppShell navigation scroll', () => {
  beforeEach(() => {
    mountCount = 0;
    vi.clearAllMocks();
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    useAuthStore.getState().setSession('tok-nav', {
      id: 'u-nav',
      fullName: 'Khách Test',
      email: 'nav@motofix.test',
      roles: ['CUSTOMER'],
      currentRole: 'CUSTOMER',
      gender: null,
    });
  });

  it('resets scroll to top with auto behavior when switching to another tab', () => {
    renderShell('/customer');
    vi.mocked(window.scrollTo).mockClear();

    const bookingsLink = screen.getAllByRole('link', { name: /Đơn của tôi/i })[0];
    fireEvent.click(bookingsLink);

    expect(screen.getByText('Bookings Content')).toBeInTheDocument();
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'auto' });
  });

  it('smoothly scrolls to top on single-click of the already active tab without reloading', () => {
    const { invalidateSpy } = renderShell('/customer');
    expect(mountCount).toBe(1);
    vi.mocked(window.scrollTo).mockClear();

    const homeLink = screen.getAllByRole('link', { name: 'Trang chủ' })[0];
    fireEvent.click(homeLink);

    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'smooth' });
    expect(mountCount).toBe(1);
    expect(invalidateSpy).not.toHaveBeenCalled();
  });

  it('does not reload when quickly clicking twice while switching from another tab', () => {
    const { invalidateSpy } = renderShell('/customer');
    expect(mountCount).toBe(1);

    const bookingsLink = screen.getAllByRole('link', { name: /Đơn của tôi/i })[0];
    // Simulate rapid double-click when switching from /customer -> /customer/bookings
    fireEvent.click(bookingsLink);
    fireEvent.click(bookingsLink);

    expect(screen.getByText('Bookings Content')).toBeInTheDocument();
    expect(mountCount).toBe(2); // 1 for initial HomeTab + 1 for BookingsTab (no double reload)
    expect(invalidateSpy).not.toHaveBeenCalled();
  });
});
