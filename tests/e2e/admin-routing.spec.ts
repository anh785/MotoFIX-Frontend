import { expect, test } from '@playwright/test';
import type { AuthUser } from '../../src/types/auth';

const admin: AuthUser = {
  id: 'test-admin',
  fullName: 'Test Admin',
  email: 'account@motofix.test',
  roles: ['CUSTOMER', 'PROVIDER', 'ADMIN'],
  currentRole: 'PROVIDER',
  gender: null,
};

test('Admin reaches /admin from login and can restore a deep link or open a new tab', async ({
  context,
  page,
}) => {
  let signedIn = false;
  const pendingTokens: string[] = [];
  const session = (accessToken: string) => ({ accessToken, tokenType: 'Bearer', user: admin });

  await context.routeWebSocket('**/ws', (socket) => socket.close());
  await context.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/auth/login') {
      signedIn = true;
      return route.fulfill({ json: session('login-token') });
    }
    if (path === '/api/auth/refresh') {
      return signedIn
        ? route.fulfill({ json: session('refreshed-token') })
        : route.fulfill({ status: 401, json: {} });
    }
    if (path === '/api/admin/providers/pending') {
      pendingTokens.push(route.request().headers().authorization);
      return route.fulfill({ json: { content: [], totalElements: 0, totalPages: 0, number: 0 } });
    }
    return route.fulfill({ json: admin });
  });

  await page.goto('/admin/providers');
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel(/Email/i).fill(admin.email);
  await page.getByPlaceholder('Nhập mật khẩu').fill('TestPass123@');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect.poll(() => pendingTokens).toContain('Bearer login-token');
  const accountLink = page.getByRole('link', { name: 'Mở trang tài khoản' });
  await expect(accountLink).toHaveAttribute('href', '/admin/account');
  await expect(accountLink).toContainText('Quản trị viên');

  await page.goto('/admin/providers');
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Danh sách hồ sơ chờ xét duyệt', exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/providers$/);
  await expect.poll(() => pendingTokens).toContain('Bearer refreshed-token');

  const otherTab = await context.newPage();
  await otherTab.goto('/');
  await expect(otherTab).toHaveURL(/\/admin$/);
  await expect(otherTab.getByTestId('admin-pending-count')).toBeVisible();
});

test('a session without ADMIN in roles cannot open an admin URL', async ({ page }) => {
  let adminRequests = 0;
  await page.routeWebSocket('**/ws', (socket) => socket.close());
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/auth/refresh') {
      return route.fulfill({
        json: {
          accessToken: 'customer-token',
          tokenType: 'Bearer',
          user: { ...admin, roles: ['CUSTOMER'], currentRole: 'ADMIN' },
        },
      });
    }
    if (path.startsWith('/api/admin/')) adminRequests += 1;
    return route.fulfill({ status: 403, json: {} });
  });

  await page.goto('/admin/providers');
  await expect(page).toHaveURL(/\/forbidden$/);
  expect(adminRequests).toBe(0);
});
