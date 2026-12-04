import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'E2ePhase1@Password!';
const CUSTOMER_NAME = 'E2E Customer Phase1';
const CUSTOMER_EMAIL = 'e2e.customer.phase1@motofix.test';
const DUAL_EMAIL = 'e2e.dual.phase2@motofix.test';

const FIXTURE_TOOL_PATH = path.resolve(process.cwd(), 'tests/tools/FixtureTool.java');
const PG_JAR_PATH =
  'C:\\Users\\Admin\\.m2\\repository\\org\\postgresql\\postgresql\\42.7.13\\postgresql-42.7.13.jar';

function runFixtureCmd(...args: string[]): string {
  return execFileSync(
    'java',
    ['-Djava.net.preferIPv4Stack=true', '-cp', PG_JAR_PATH, FIXTURE_TOOL_PATH, ...args],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  ).trim();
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

test.describe('Phase 02 – Auth, Role Switch, Multi-Tab Session & WebSocket E2E', () => {
  test('register validation, duplicate email/phone, success registration and login', async ({
    page,
  }) => {
    const regEmail = 'e2e.register.phase2@motofix.test';
    const regPhone = '0999000299';

    await page.goto('/register');

    // Validation errors
    await page.getByRole('button', { name: 'Đăng ký tài khoản' }).click();
    await expect(page.getByText('Vui lòng nhập họ và tên')).toBeVisible();

    // Duplicate email against real Backend
    await page.getByLabel(/Họ và tên/i).fill('E2E Registered');
    await page.getByLabel(/Email/i).fill(CUSTOMER_EMAIL);
    await page.getByLabel(/Số điện thoại/i).fill(regPhone);
    await page.getByLabel(/^Mật khẩu/i).fill(PASSWORD);
    await page.getByLabel(/Xác nhận mật khẩu/i).fill(PASSWORD);
    await page.getByRole('button', { name: 'Đăng ký tài khoản' }).click();
    await expect(
      page.getByText('Email này đã được đăng ký. Vui lòng sử dụng email khác.'),
    ).toBeVisible();

    // Duplicate phone against real Backend
    await page.getByLabel(/Email/i).fill(regEmail);
    await page.getByLabel(/Số điện thoại/i).fill('0999000101');
    await page.getByRole('button', { name: 'Đăng ký tài khoản' }).click();
    await expect(page.getByText('Số điện thoại này đã được đăng ký.')).toBeVisible();

    // Valid registration
    await page.getByLabel(/Số điện thoại/i).fill(regPhone);
    await page.getByRole('button', { name: 'Đăng ký tài khoản' }).click();
    await expect(page).toHaveURL(/\/login$/);

    // Log in with newly registered account
    await page.getByPlaceholder('Nhập mật khẩu').fill(PASSWORD);
    await page.getByRole('button', { name: 'Đăng nhập' }).click();
    await expect(page).toHaveURL(/\/customer$/);
    await expect(page.getByText('E2E Registered', { exact: true })).toBeVisible();

    await logoutThroughUi(page);
  });

  test('forgot password, expired/wrong/reused token, reset password, and locked account handling', async ({
    page,
  }) => {
    const resetUserEmail = 'e2e.reset.phase2@motofix.test';
    const resetUserPhone = '0999000301';
    const newPassword = 'E2eNewPassword123@';

    // Register isolated fixture user for reset & lock flow
    await page.goto('/register');
    await page.getByLabel(/Họ và tên/i).fill('E2E Reset User');
    await page.getByLabel(/Email/i).fill(resetUserEmail);
    await page.getByLabel(/Số điện thoại/i).fill(resetUserPhone);
    await page.getByLabel(/^Mật khẩu/i).fill(PASSWORD);
    await page.getByLabel(/Xác nhận mật khẩu/i).fill(PASSWORD);
    await page.getByRole('button', { name: 'Đăng ký tài khoản' }).click();
    await expect(page).toHaveURL(/\/login$/);

    // Non-existent email
    await page.goto('/forgot-password');
    await page.getByLabel(/Email tài khoản/i).fill('missing.user@motofix.test');
    await page.getByRole('button', { name: 'Gửi yêu cầu đặt lại mật khẩu' }).click();
    await expect(page.getByText('Không tìm thấy tài khoản với email này.')).toBeVisible();

    // Valid forgot password
    await page.getByLabel(/Email tài khoản/i).fill(resetUserEmail);
    await page.getByRole('button', { name: 'Gửi yêu cầu đặt lại mật khẩu' }).click();
    await expect(page).toHaveURL(/\/reset-password$/);

    const firstToken = runFixtureCmd('get-reset-token', resetUserEmail);
    expect(firstToken.length).toBeGreaterThan(10);

    // Wrong token
    await page.getByLabel(/Mã đặt lại mật khẩu/i).fill('wrong-token-value');
    await page.getByLabel(/^Mật khẩu mới/i).fill(newPassword);
    await page.getByLabel(/Xác nhận mật khẩu mới/i).fill(newPassword);
    await page.getByRole('button', { name: 'Xác nhận đặt lại mật khẩu' }).click();
    await expect(
      page.getByText('Mã đặt lại mật khẩu không đúng hoặc đã hết hiệu lực.'),
    ).toBeVisible();

    // Expired token
    runFixtureCmd('expire-reset-token', resetUserEmail);
    await page.getByLabel(/Mã đặt lại mật khẩu/i).fill(firstToken);
    await page.getByRole('button', { name: 'Xác nhận đặt lại mật khẩu' }).click();
    await expect(
      page.getByText('Mã đặt lại mật khẩu đã hết hạn. Vui lòng yêu cầu mã mới.'),
    ).toBeVisible();

    // Request fresh token and reset password successfully
    await page.goto('/forgot-password');
    await page.getByLabel(/Email tài khoản/i).fill(resetUserEmail);
    await page.getByRole('button', { name: 'Gửi yêu cầu đặt lại mật khẩu' }).click();
    await expect(page).toHaveURL(/\/reset-password$/);

    const secondToken = runFixtureCmd('get-reset-token', resetUserEmail);
    expect(secondToken).not.toBe(firstToken);

    await page.getByLabel(/Mã đặt lại mật khẩu/i).fill(secondToken);
    await page.getByLabel(/^Mật khẩu mới/i).fill(newPassword);
    await page.getByLabel(/Xác nhận mật khẩu mới/i).fill(newPassword);
    await page.getByRole('button', { name: 'Xác nhận đặt lại mật khẩu' }).click();
    await expect(page).toHaveURL(/\/login$/);

    // Old password rejected, new password works
    await loginThroughUi(page, resetUserEmail, PASSWORD);
    await expect(page.getByRole('alert').filter({ hasText: 'Email hoặc mật khẩu' })).toBeVisible();

    await loginThroughUi(page, resetUserEmail, newPassword);
    await expect(page).toHaveURL(/\/customer$/);
    await logoutThroughUi(page);

    // Token reuse rejected
    await page.goto('/reset-password');
    await page.getByLabel(/^Email/i).fill(resetUserEmail);
    await page.getByLabel(/Mã đặt lại mật khẩu/i).fill(secondToken);
    await page.getByLabel(/^Mật khẩu mới/i).fill('AnotherPass123@');
    await page.getByLabel(/Xác nhận mật khẩu mới/i).fill('AnotherPass123@');
    await page.getByRole('button', { name: 'Xác nhận đặt lại mật khẩu' }).click();
    await expect(
      page.getByText('Mã đặt lại mật khẩu không đúng hoặc đã hết hiệu lực.'),
    ).toBeVisible();

    // Locked account blocked from forgot-password
    runFixtureCmd('lock-user', resetUserEmail);
    await page.goto('/forgot-password');
    await page.getByLabel(/Email tài khoản/i).fill(resetUserEmail);
    await page.getByRole('button', { name: 'Gửi yêu cầu đặt lại mật khẩu' }).click();
    await expect(page.getByText(/đang bị khóa/i)).toBeVisible();
  });

  test('change password in session revokes tokens, syncs second tab, and verifies new password', async ({
    context,
  }) => {
    const cpEmail = 'e2e.changepwd.phase2@motofix.test';
    const cpPhone = '0999000302';
    const updatedPassword = 'UpdatedPass123@';

    const tab1 = await context.newPage();
    await tab1.goto('/register');
    await tab1.getByLabel(/Họ và tên/i).fill('E2E Change Pwd');
    await tab1.getByLabel(/Email/i).fill(cpEmail);
    await tab1.getByLabel(/Số điện thoại/i).fill(cpPhone);
    await tab1.getByLabel(/^Mật khẩu/i).fill(PASSWORD);
    await tab1.getByLabel(/Xác nhận mật khẩu/i).fill(PASSWORD);
    await tab1.getByRole('button', { name: 'Đăng ký tài khoản' }).click();
    await expect(tab1).toHaveURL(/\/login$/);

    await loginThroughUi(tab1, cpEmail, PASSWORD);
    await expect(tab1).toHaveURL(/\/customer$/);

    const tab2 = await context.newPage();
    await tab2.goto('/customer');
    await expect(tab2).toHaveURL(/\/customer$/);
    await expect(tab2.getByText('E2E Change Pwd')).toBeVisible();

    await tab1.getByRole('link', { name: 'Tài khoản' }).first().click();
    await expect(tab1).toHaveURL(/\/customer\/account$/);
    await tab1.getByRole('link', { name: /Đổi mật khẩu/i }).click();
    await expect(tab1).toHaveURL(/\/customer\/change-password$/);

    // Wrong current password
    await tab1.getByLabel(/Mật khẩu hiện tại/i).fill('WrongCurrent123!');
    await tab1.getByLabel(/^Mật khẩu mới/i).fill(updatedPassword);
    await tab1.getByLabel(/Xác nhận mật khẩu mới/i).fill(updatedPassword);
    await tab1.getByRole('button', { name: 'Cập nhật mật khẩu' }).click();
    await expect(tab1.getByText('Mật khẩu hiện tại không chính xác.')).toBeVisible();

    // Valid change password
    await tab1.getByLabel(/Mật khẩu hiện tại/i).fill(PASSWORD);
    await tab1.getByRole('button', { name: 'Cập nhật mật khẩu' }).click();

    await expect(tab1).toHaveURL(/\/login$/);
    await expect(tab2).toHaveURL(/\/login$/, { timeout: 10_000 });

    // Old password rejected, new password succeeds
    await loginThroughUi(tab1, cpEmail, PASSWORD);
    await expect(tab1.getByRole('alert').filter({ hasText: 'Email hoặc mật khẩu' })).toBeVisible();

    await loginThroughUi(tab1, cpEmail, updatedPassword);
    await expect(tab1).toHaveURL(/\/customer$/);

    await tab2.close();
    await logoutThroughUi(tab1);
  });

  test('role switch Customer <-> Provider, cross-tab sync, and 409 active booking guard', async ({
    context,
  }) => {
    const tab1 = await context.newPage();
    await loginThroughUi(tab1, DUAL_EMAIL);
    await expect(tab1).toHaveURL(/\/customer$/);
    await expect(tab1.locator('body')).toHaveAttribute('data-theme', 'customer');
    await expect(tab1.getByText('Realtime: Đã kết nối')).toBeVisible({ timeout: 10_000 });

    const tab2 = await context.newPage();
    await tab2.goto('/customer');
    await expect(tab2).toHaveURL(/\/customer$/);
    await expect(tab2.locator('body')).toHaveAttribute('data-theme', 'customer');

    // Switch Customer -> Provider on tab1 from Account page (UI V12 placement)
    await tab1.getByRole('link', { name: 'Tài khoản' }).first().click();
    await expect(tab1).toHaveURL(/\/customer\/account$/);
    await tab1.getByRole('button', { name: /Sang chế độ Thợ/i }).click();
    await expect(tab1).toHaveURL(/\/provider$/);
    await expect(tab1.locator('body')).toHaveAttribute('data-theme', 'provider');
    await expect(tab1.getByText('Realtime: Đã kết nối')).toBeVisible({ timeout: 10_000 });

    // tab2 syncs automatically to /provider with provider theme
    await expect(tab2).toHaveURL(/\/provider$/, { timeout: 10_000 });
    await expect(tab2.locator('body')).toHaveAttribute('data-theme', 'provider');

    // Create active booking -> role switch & logout return 409 and preserve session
    runFixtureCmd('create-active-booking', DUAL_EMAIL);

    await tab1.getByRole('link', { name: 'Tài khoản' }).first().click();
    await expect(tab1).toHaveURL(/\/provider\/account$/);

    await tab1.getByRole('button', { name: /Sang Khách hàng/i }).click();
    await expect(tab1.getByText(/Không thể chuyển vai trò khi đang có đơn cứu hộ/i)).toBeVisible();
    await expect(tab1).toHaveURL(/\/provider\/account$/);

    await tab1.getByRole('button', { name: 'Đăng xuất' }).first().click();
    await tab1.getByRole('dialog').getByRole('button', { name: 'Đăng xuất' }).click();
    await expect(tab1.getByText(/Không thể đăng xuất khi đang có đơn cứu hộ/i)).toBeVisible();
    await expect(tab1).toHaveURL(/\/provider\/account$/);

    // Remove active booking -> switch back Provider -> Customer succeeds
    runFixtureCmd('delete-fixture-bookings', DUAL_EMAIL);
    await tab1.getByRole('button', { name: /Sang Khách hàng/i }).click();
    await expect(tab1).toHaveURL(/\/customer$/);
    await expect(tab1.locator('body')).toHaveAttribute('data-theme', 'customer');
    await expect(tab2).toHaveURL(/\/customer$/, { timeout: 10_000 });

    await tab2.close();
    await logoutThroughUi(tab1);
  });

  test('3 tabs concurrent F5 refresh, logout sync across tabs, storage security, and responsive layout', async ({
    context,
  }) => {
    const tab1 = await context.newPage();
    const tab2 = await context.newPage();
    const tab3 = await context.newPage();

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    await loginThroughUi(tab1, CUSTOMER_EMAIL);
    await expect(tab1).toHaveURL(/\/customer$/);
    await expect(tab1.getByText(CUSTOMER_NAME)).toBeVisible();

    let expectedProviderProfile404s = 0;
    const unexpectedErrorResponses: string[] = [];
    tab1.on('response', (res) => {
      if (res.status() === 404 && res.url().includes('/api/providers/me')) {
        expectedProviderProfile404s += 1;
        return;
      }
      if (res.status() >= 400) {
        unexpectedErrorResponses.push(`${res.status()} ${res.url()}`);
      }
    });
    tab1.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    tab1.on('pageerror', (err) => pageErrors.push(err.message));

    await Promise.all([tab2.goto('/customer'), tab3.goto('/customer')]);
    await expect(tab2.getByText(CUSTOMER_NAME)).toBeVisible();
    await expect(tab3.getByText(CUSTOMER_NAME)).toBeVisible();

    // Simultaneous F5 across 3 tabs
    await Promise.all([tab1.reload(), tab2.reload(), tab3.reload()]);
    await expect(tab1).toHaveURL(/\/customer$/);
    await expect(tab2).toHaveURL(/\/customer$/);
    await expect(tab3).toHaveURL(/\/customer$/);
    await expect(tab1.getByText(CUSTOMER_NAME)).toBeVisible();
    await expect(tab2.getByText(CUSTOMER_NAME)).toBeVisible();
    await expect(tab3.getByText(CUSTOMER_NAME)).toBeVisible();

    // Customer without PROVIDER role does not see switch button on Account page
    await tab1.goto('/customer/account');
    await expect(tab1.getByText(CUSTOMER_EMAIL)).toBeVisible();
    await expect(tab1.getByRole('button', { name: /Sang chế độ Thợ/i })).toHaveCount(0);

    // Responsive check across Phase 02 authenticated pages
    const viewports = [360, 390, 768, 1024, 1440];
    for (const url of ['/customer/account', '/customer/change-password']) {
      await tab1.goto(url);
      for (const width of viewports) {
        await tab1.setViewportSize({ width, height: 800 });
        const overflow = await tab1.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        );
        expect(overflow, `Overflow at ${url} (${width}px)`).toBe(false);
      }
    }

    // No tokens/passwords/reset tokens in browser storage
    const storageDump = await tab1.evaluate(() => ({
      local: { ...window.localStorage },
      session: { ...window.sessionStorage },
    }));
    const serialized = JSON.stringify(storageDump).toLowerCase();
    expect(serialized).not.toContain('accesstoken');
    expect(serialized).not.toContain('refreshtoken');
    expect(serialized).not.toContain('password');
    expect(serialized).not.toContain('eyj');

    // Logout on tab1 syncs tab2 & tab3
    await logoutThroughUi(tab1);
    await expect(tab2).toHaveURL(/\/login$/, { timeout: 10_000 });
    await expect(tab3).toHaveURL(/\/login$/, { timeout: 10_000 });

    const remainingConsoleErrors = [...consoleErrors];
    for (let i = 0; i < expectedProviderProfile404s; i += 1) {
      const idx = remainingConsoleErrors.findIndex((text) =>
        text.includes('the server responded with a status of 404'),
      );
      if (idx >= 0) {
        remainingConsoleErrors.splice(idx, 1);
      }
    }
    expect(unexpectedErrorResponses).toEqual([]);
    expect(remainingConsoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);

    await tab2.close();
    await tab3.close();
  });
});
