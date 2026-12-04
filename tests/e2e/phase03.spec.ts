import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'E2ePhase1@Password!';
const CUSTOMER_EMAIL = 'e2e.customer.phase1@motofix.test';
const OTHER_EMAIL = 'e2e.dual.phase2@motofix.test';

const FIXTURE_TOOL_PATH = path.resolve(process.cwd(), 'tests/tools/FixtureTool.java');
const PG_JAR_PATH =
  'C:\\Users\\Admin\\.m2\\repository\\org\\postgresql\\postgresql\\42.7.13\\postgresql-42.7.13.jar';

// Valid 1x1 PNG buffer for real multipart avatar upload testing against Supabase Storage
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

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

test.describe('Phase 03 – Customer Home, Profile/Avatar, Vehicles & Active Booking E2E', () => {
  test.beforeEach(() => {
    runFixtureCmd('delete-fixture-bookings', CUSTOMER_EMAIL);
  });

  test('customer home displays real greeting, handles 204 vs 200 active booking, and handles API errors', async ({
    page,
  }) => {
    await loginThroughUi(page, CUSTOMER_EMAIL);
    await expect(page).toHaveURL(/\/customer$/);

    // 204 No active booking -> shows Yêu cầu cứu hộ & static issues
    await expect(page.getByText(/Chào Customer Phase1/i)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Yêu cầu cứu hộ' })).toBeVisible();
    await expect(page.getByText('Xẹp lốp')).toBeVisible();
    await expect(page.getByText('Đề không nổ')).toBeVisible();
    await expect(page.getByText('Chết máy')).toBeVisible();
    await expect(page.getByText('Phanh có vấn đề')).toBeVisible();

    // Real active booking (200 OK) -> switches CTA to Theo dõi đơn cứu hộ
    runFixtureCmd('create-active-booking', CUSTOMER_EMAIL);
    await page.reload();
    await expect(page).toHaveURL(/\/customer$/);
    await expect(page.getByText('Đơn cứu hộ đang hoạt động')).toBeVisible();
    await expect(page.getByText('Đang tìm thợ')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Theo dõi đơn cứu hộ' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Yêu cầu cứu hộ' })).toHaveCount(0);

    // Navigate directly to active booking detail/searching page
    await page.getByRole('button', { name: 'Theo dõi đơn cứu hộ' }).first().click();
    await expect(page).toHaveURL(/\/customer\/bookings\/[a-f0-9-]+$/i);
    await expect(page.getByText('E2E active booking guard test')).toBeVisible();

    // Cleanup active booking -> returns to 204 state
    runFixtureCmd('delete-fixture-bookings', CUSTOMER_EMAIL);
    await page.goto('/customer');
    await expect(page.getByRole('button', { name: 'Yêu cầu cứu hộ' })).toBeVisible();

    // API error on /api/bookings/active does not pretend no booking
    await page.route('**/api/bookings/active', async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ status: 500, message: 'Internal server error' }),
      });
    });
    await page.reload();
    await expect(page.getByText('Không thể kiểm tra đơn cứu hộ hiện tại')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Yêu cầu cứu hộ' })).toHaveCount(0);
    await page.unroute('**/api/bookings/active');

    await logoutThroughUi(page);
  });

  test('profile update, duplicate phone validation, read-only email, and real avatar upload via /api/media', async ({
    page,
  }) => {
    const profileEmail = 'e2e.profile.phase3@motofix.test';
    const profilePhone = '0999000401';

    // Register isolated fixture customer
    await page.goto('/register');
    await page.getByLabel(/Họ và tên/i).fill('E2E Profile User');
    await page.getByLabel(/Email/i).fill(profileEmail);
    await page.getByLabel(/Số điện thoại/i).fill(profilePhone);
    await page.getByLabel(/^Mật khẩu/i).fill(PASSWORD);
    await page.getByLabel(/Xác nhận mật khẩu/i).fill(PASSWORD);
    await page.getByRole('button', { name: 'Đăng ký tài khoản' }).click();
    await expect(page).toHaveURL(/\/login$/);

    await loginThroughUi(page, profileEmail);
    await expect(page).toHaveURL(/\/customer$/);

    // Navigate to Account -> Profile
    await page.getByRole('link', { name: 'Tài khoản' }).first().click();
    await expect(page).toHaveURL(/\/customer\/account$/);
    await expect(page.getByText(profileEmail)).toBeVisible();
    await page.getByRole('link', { name: /Thông tin cá nhân/i }).click();
    await expect(page).toHaveURL(/\/customer\/profile$/);

    const emailInput = page.getByLabel(/Email/i);
    await expect(emailInput).toBeDisabled();

    // Duplicate phone error from Backend (0999000101 belongs to CUSTOMER_EMAIL)
    await page.getByLabel(/Số điện thoại/i).fill('0999000101');
    await page.getByRole('button', { name: 'Lưu thông tin' }).click();
    await expect(page.getByText('Số điện thoại này đã được đăng ký.')).toBeVisible();

    // Invalid avatar format rejected client-side
    const fileInput = page.getByLabel('Chọn ảnh đại diện');
    await fileInput.setInputFiles({
      name: 'video.mp4',
      mimeType: 'video/mp4',
      buffer: Buffer.from('fake-video'),
    });
    await expect(
      page
        .getByRole('alert')
        .filter({ hasText: /Chỉ hỗ trợ ảnh định dạng JPG, JPEG, PNG hoặc WebP/i }),
    ).toBeVisible();

    // Valid PNG avatar upload + profile update
    await page.getByLabel(/Họ và tên/i).fill('Nguyễn Minh Hoàng');
    await page.getByLabel(/Số điện thoại/i).fill('0999000409');
    await page.getByLabel(/Giới tính/i).selectOption('MALE');

    await fileInput.setInputFiles({
      name: 'avatar.png',
      mimeType: 'image/png',
      buffer: Buffer.from(TINY_PNG_BASE64, 'base64'),
    });

    const mediaResponsePromise = page.waitForResponse(
      (res) => res.url().includes('/api/media') && res.request().method() === 'POST',
    );
    const profileResponsePromise = page.waitForResponse(
      (res) => res.url().includes('/api/users/me') && res.request().method() === 'PUT',
    );

    await page.getByRole('button', { name: 'Lưu thông tin' }).click();
    const mediaRes = await mediaResponsePromise;
    expect(mediaRes.status()).toBe(200);
    const profileRes = await profileResponsePromise;
    expect(profileRes.status()).toBe(200);

    await expect(page.getByText('Đã cập nhật thông tin cá nhân')).toBeVisible();

    // Topbar & Home immediately reflect updated name without extra F5
    await expect(page.locator('header').getByText('Nguyễn Minh Hoàng')).toBeVisible();

    // F5 persists updated profile & avatar URL from Supabase
    await page.reload();
    await expect(page.getByLabel(/Họ và tên/i)).toHaveValue('Nguyễn Minh Hoàng');
    await expect(page.getByLabel(/Số điện thoại/i)).toHaveValue('0999000409');
    const avatarImg = page.locator('img[alt="Nguyễn Minh Hoàng"]').first();
    await expect(avatarImg).toHaveAttribute('src', /supabase\.co/i);

    await page.goto('/customer');
    await expect(page.getByText(/Chào Minh Hoàng/i)).toBeVisible();

    await logoutThroughUi(page);
  });

  test('vehicles CRUD, license plate clearing, cache sync, ownership check, and responsive viewports', async ({
    page,
  }) => {
    await loginThroughUi(page, CUSTOMER_EMAIL);
    await expect(page).toHaveURL(/\/customer$/);

    // Go to Account -> Vehicles
    await page.getByRole('link', { name: 'Tài khoản' }).first().click();
    await expect(page).toHaveURL(/\/customer\/account$/);
    await expect(page.getByText('0 xe đã lưu · thêm, sửa, xóa')).toBeVisible();
    await page
      .getByRole('link', { name: /Xe của tôi/i })
      .first()
      .click();
    await expect(page).toHaveURL(/\/customer\/vehicles$/);

    await expect(page.getByText('Bạn chưa lưu xe nào')).toBeVisible();

    // Add vehicle
    await page.getByLabel(/Hãng xe/i).fill('Honda');
    await page.getByLabel(/Dòng xe/i).fill('Air Blade');
    await page.getByLabel(/Biển số/i).fill('59D1-888.88');
    await page.getByRole('button', { name: 'Thêm xe' }).click();

    await expect(page.getByText('Honda Air Blade')).toBeVisible();
    await expect(page.getByText('Biển số: 59D1-888.88')).toBeVisible();

    // Account page reflects updated count from cache without reload
    await page.getByRole('link', { name: 'Quay lại tài khoản' }).click();
    await expect(page).toHaveURL(/\/customer\/account$/);
    await expect(page.getByText('1 xe đã lưu · thêm, sửa, xóa')).toBeVisible();

    // Return to Vehicles -> edit & clear license plate
    await page
      .getByRole('link', { name: /Xe của tôi/i })
      .first()
      .click();
    await expect(page).toHaveURL(/\/customer\/vehicles$/);
    await page.getByRole('button', { name: 'Sửa xe Honda Air Blade' }).click();
    await page.getByLabel(/Dòng xe/i).fill('Air Blade 160');
    await page.getByLabel(/Biển số/i).fill('');
    await page.getByRole('button', { name: 'Lưu thay đổi' }).click();

    await expect(page.getByText('Honda Air Blade 160')).toBeVisible();
    await expect(page.getByText('Biển số: Chưa cập nhật')).toBeVisible();

    // F5 verifies persistence on Supabase
    await page.reload();
    await expect(page.getByText('Honda Air Blade 160')).toBeVisible();
    await expect(page.getByText('Biển số: Chưa cập nhật')).toBeVisible();

    // Ownership check against real Backend: cannot update/delete another user's vehicle (403)
    const otherVehicleId = runFixtureCmd('create-other-vehicle', OTHER_EMAIL);
    const forbiddenStatuses = await page.evaluate(async (vid) => {
      const refreshRes = await fetch('/api/auth/refresh', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-MotoFix-CSRF': '1' },
      });
      const auth = (await refreshRes.json()) as { accessToken: string };
      const putRes = await fetch(`/api/users/me/vehicles/${vid}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${auth.accessToken}`,
        },
        body: JSON.stringify({ brand: 'Hack', model: 'Hack' }),
      });
      const delRes = await fetch(`/api/users/me/vehicles/${vid}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${auth.accessToken}` },
      });
      return [putRes.status, delRes.status];
    }, otherVehicleId);
    expect(forbiddenStatuses).toEqual([403, 403]);

    // Reload after refresh rotation above so UI has fresh session cookie, then test delete cancel + confirm
    await page.reload();
    await page.getByRole('button', { name: 'Xóa xe Honda Air Blade 160' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Hủy' }).click();
    await expect(page.getByText('Honda Air Blade 160')).toBeVisible();

    await page.getByRole('button', { name: 'Xóa xe Honda Air Blade 160' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Xóa xe' }).click();
    await expect(page.getByText('Bạn chưa lưu xe nào')).toBeVisible();

    // Responsive checks across Customer Phase 03 pages
    const viewports = [360, 390, 768, 1024, 1440];
    for (const url of [
      '/customer',
      '/customer/bookings',
      '/customer/account',
      '/customer/profile',
      '/customer/vehicles',
    ]) {
      await page.goto(url);
      await expect(page.getByRole('button', { name: 'Đăng xuất' }).first()).toBeVisible({
        timeout: 15_000,
      });
      for (const width of viewports) {
        await page.setViewportSize({ width, height: 800 });
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        );
        expect(overflow, `Overflow at ${url} (${width}px)`).toBe(false);
      }
    }

    await logoutThroughUi(page);
  });
});
