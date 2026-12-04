import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'E2ePhase1@Password!';
const CUSTOMER_NAME = 'E2E Customer Phase1';
const CUSTOMER_EMAIL = 'e2e.customer.phase1@motofix.test';
const PROVIDER_EMAIL = 'e2e.provider.phase1@motofix.test';
const ADMIN_EMAIL = 'e2e.admin.phase1@motofix.test';

const FIXTURE_TOOL_PATH = path.resolve(process.cwd(), 'tests/tools/FixtureTool.java');
const PG_JAR_PATH =
  'C:\\Users\\Admin\\.m2\\repository\\org\\postgresql\\postgresql\\42.7.13\\postgresql-42.7.13.jar';

function revokeUserSessions(email: string) {
  execFileSync(
    'java',
    ['-Djava.net.preferIPv4Stack=true', '-cp', PG_JAR_PATH, FIXTURE_TOOL_PATH, 'revoke', email],
    {
      stdio: 'pipe',
    },
  );
}

async function loginThroughUi(page: Page, email: string, password = PASSWORD) {
  await page.goto('/login');
  await page.getByLabel(/Email/i).fill(email);
  await page.getByPlaceholder('Nhập mật khẩu').fill(password);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
}

async function logoutThroughUi(page: Page) {
  await page.getByRole('button', { name: 'Đăng xuất' }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Đăng xuất' }).click();
  await expect(page).toHaveURL(/\/login$/, { timeout: 15_000 });
}

test.describe('Phase 01 – Real Backend & Supabase E2E Verification', () => {
  test('unauthenticated / and protected routes redirect to /login', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/);

    await page.goto('/customer');
    await expect(page).toHaveURL(/\/login$/);

    await page.goto('/provider');
    await expect(page).toHaveURL(/\/login$/);

    await page.goto('/admin');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('login validation and invalid credentials error handling', async ({ page }) => {
    await page.goto('/login');

    // Empty submit validation
    await page.getByRole('button', { name: 'Đăng nhập' }).click();
    await expect(page.getByText('Vui lòng nhập email')).toBeVisible();
    await expect(page.getByText('Vui lòng nhập mật khẩu')).toBeVisible();

    // Invalid email format
    await page.getByLabel(/Email/i).fill('not-an-email');
    await page.getByRole('button', { name: 'Đăng nhập' }).click();
    await expect(page.getByText('Định dạng email không hợp lệ')).toBeVisible();

    // Password toggle
    const pwdInput = page.getByPlaceholder('Nhập mật khẩu');
    await expect(pwdInput).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Hiện mật khẩu' }).click();
    await expect(pwdInput).toHaveAttribute('type', 'text');

    // Wrong credentials against real Spring Boot Backend
    await page.getByLabel(/Email/i).fill(CUSTOMER_EMAIL);
    await pwdInput.fill('WrongPassword123!');
    await page.getByRole('button', { name: 'Đăng nhập' }).click();

    await expect(page.getByRole('alert').filter({ hasText: 'Email hoặc mật khẩu' })).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('customer login, role routing, F5 restore, cache dedupe, WS single connection, no token leak, and logout', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    let wsCount = 0;
    page.on('websocket', (ws) => {
      if (ws.url().includes('/ws')) {
        wsCount += 1;
      }
    });

    let profileFetchCount = 0;
    page.on('request', (req) => {
      if (req.url().includes('/api/users/me') && req.method() === 'GET') {
        profileFetchCount += 1;
      }
    });

    await loginThroughUi(page, CUSTOMER_EMAIL);
    await expect(page).toHaveURL(/\/customer$/);
    await expect(page.locator('body')).toHaveAttribute('data-theme', 'customer');
    await expect(page.getByText(CUSTOMER_NAME)).toBeVisible();

    // Track console errors once authenticated (initial guest /login bootstrap may return expected 401 for HttpOnly cookie probe)
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    // WebSocket connects once after login
    await expect(page.getByText('Realtime: Đã kết nối')).toBeVisible({ timeout: 10_000 });
    expect(wsCount).toBe(1);

    // No tokens or sensitive keys in localStorage / sessionStorage
    const storageDump = await page.evaluate(() => ({
      local: { ...window.localStorage },
      session: { ...window.sessionStorage },
    }));
    const serializedStorage = JSON.stringify(storageDump).toLowerCase();
    expect(serializedStorage).not.toContain('accesstoken');
    expect(serializedStorage).not.toContain('refreshtoken');
    expect(serializedStorage).not.toContain('eyj');

    // Navigate between customer routes -> no duplicate WS and TanStack Query caches /users/me
    const initialFetches = profileFetchCount;
    await page.getByRole('link', { name: 'Đơn của tôi' }).first().click();
    await expect(page).toHaveURL(/\/customer\/bookings$/);
    await page.getByRole('link', { name: 'Tài khoản' }).first().click();
    await expect(page).toHaveURL(/\/customer\/account$/);
    expect(wsCount).toBe(1);
    expect(profileFetchCount).toBe(initialFetches);

    // Cross-role access blocked -> /forbidden
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/forbidden$/);
    await expect(page.getByText('403')).toBeVisible();

    // F5 reload restores session via HttpOnly refresh cookie
    await page.goto('/customer');
    await expect(page).toHaveURL(/\/customer$/);
    await expect(page.getByText(CUSTOMER_NAME)).toBeVisible();
    await page.reload();
    await expect(page).toHaveURL(/\/customer$/);
    await expect(page.getByText(CUSTOMER_NAME)).toBeVisible();
    await expect(page.getByText('Realtime: Đã kết nối')).toBeVisible({ timeout: 10_000 });

    // Logout cleans session, cache, cookie, and disconnects WS
    await logoutThroughUi(page);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);

    // Accessing protected route after logout redirects to /login
    await page.goto('/customer');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('provider and admin role logins route and theme properly', async ({ page }) => {
    await loginThroughUi(page, PROVIDER_EMAIL);
    await expect(page).toHaveURL(/\/provider$/);
    await expect(page.locator('body')).toHaveAttribute('data-theme', 'provider');
    await expect(page.getByText('E2E Provider Phase1')).toBeVisible();
    await page.getByRole('link', { name: 'Tài khoản' }).first().click();
    await expect(page).toHaveURL(/\/provider\/account$/);
    await expect(page.getByText(PROVIDER_EMAIL)).toBeVisible();
    await page.goto('/customer');
    await expect(page).toHaveURL(/\/forbidden$/);
    await page.goto('/provider');
    await logoutThroughUi(page);

    await loginThroughUi(page, ADMIN_EMAIL);
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.locator('body')).toHaveAttribute('data-theme', 'admin');
    await expect(page.getByText(ADMIN_EMAIL)).toBeVisible();
    await page.goto('/provider');
    await expect(page).toHaveURL(/\/forbidden$/);
    await page.goto('/admin');
    await logoutThroughUi(page);
  });

  test('revoked refresh session redirects to /login on F5', async ({ page }) => {
    await loginThroughUi(page, CUSTOMER_EMAIL);
    await expect(page).toHaveURL(/\/customer$/);

    // Revoke active session in Supabase directly
    revokeUserSessions(CUSTOMER_EMAIL);

    // F5 reload attempts /api/auth/refresh -> 401 -> redirects to /login
    await page.reload();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('expired access token triggers single refresh and replays request against real backend', async ({
    page,
  }) => {
    await loginThroughUi(page, CUSTOMER_EMAIL);
    await expect(page).toHaveURL(/\/customer$/);
    await expect(page.getByText(CUSTOMER_NAME)).toBeVisible();

    let refreshPosts = 0;
    let simulateExpiredOnce = true;

    await page.route('**/api/auth/refresh', async (route) => {
      if (route.request().method() === 'POST') {
        refreshPosts += 1;
      }
      await route.continue();
    });

    await page.route('**/api/users/me/vehicles', async (route) => {
      if (simulateExpiredOnce) {
        simulateExpiredOnce = false;
        await route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({ status: 401, message: 'Unauthorized' }),
        });
        return;
      }
      await route.continue();
    });

    const replayPromise = page.waitForResponse(
      (res) => res.url().includes('/api/users/me/vehicles') && res.status() === 200,
    );
    await page.getByRole('link', { name: 'Tài khoản' }).first().click();
    await expect(page).toHaveURL(/\/customer\/account$/);
    await page.getByRole('link', { name: /Xe của tôi/i }).click();
    await expect(page).toHaveURL(/\/customer\/vehicles$/);
    await replayPromise;
    await page.getByRole('link', { name: 'Trang chủ' }).first().click();
    await expect(page).toHaveURL(/\/customer$/);

    expect(refreshPosts).toBe(1);
    await expect(page.getByText(CUSTOMER_NAME)).toBeVisible();
    await logoutThroughUi(page);
  });

  test('responsive layout check at 360, 390, 768, 1024, 1440px without horizontal overflow', async ({
    page,
  }) => {
    const viewports = [360, 390, 768, 1024, 1440];

    await page.goto('/login');
    for (const width of viewports) {
      await page.setViewportSize({ width, height: 800 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow, `Login overflow at ${width}px`).toBe(false);
    }

    await loginThroughUi(page, CUSTOMER_EMAIL);
    await expect(page).toHaveURL(/\/customer$/);

    for (const width of viewports) {
      await page.setViewportSize({ width, height: 800 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow, `Customer workspace overflow at ${width}px`).toBe(false);
    }

    await logoutThroughUi(page);
  });
});
