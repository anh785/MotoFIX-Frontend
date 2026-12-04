import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const PASSWORD = 'E2ePhase1@Password!';
const CUSTOMER_EMAIL = 'e2e.customer.phase1@motofix.test';
const PROVIDER_EMAIL = 'e2e.provider.phase1@motofix.test';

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

test.describe('Phase 07 LIVE – Natural JWT Expiry Chat WebSocket Recovery', () => {
  test.skip(
    process.env.E2E_WS_EXPIRY !== '1',
    'Requires Backend started with JWT_EXPIRATION=15000 (E2E_WS_EXPIRY=1)',
  );

  test('naturally expired JWT refreshes token, reconnects chat subscription, and receives counterpart message', async ({
    browser,
  }) => {
    test.setTimeout(110_000);
    runFixtureCmd('delete-fixture-bookings', CUSTOMER_EMAIL);
    runFixtureCmd('setup-provider-candidate', PROVIDER_EMAIL, '10.768', '106.685', '10');

    const customerCtx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      permissions: ['geolocation'],
      geolocation: { latitude: 10.7629, longitude: 106.6821, accuracy: 25 },
    });
    const providerCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });

    const customerPage = await customerCtx.newPage();
    const providerPage = await providerCtx.newPage();

    try {
      await customerPage.goto('/login');
      await customerPage.getByLabel(/Email/i).fill(CUSTOMER_EMAIL);
      await customerPage.getByPlaceholder('Nhập mật khẩu').fill(PASSWORD);
      await customerPage.getByRole('button', { name: 'Đăng nhập' }).click();
      await expect(customerPage).toHaveURL(/\/customer$/);

      await customerPage.getByRole('button', { name: 'Yêu cầu cứu hộ' }).click();
      const revPromise = customerPage.waitForResponse(
        (res) =>
          res.url().includes('api.mapbox.com/search/geocode/v6/reverse') && res.status() === 200,
      );
      await customerPage.getByRole('button', { name: 'Vị trí hiện tại', exact: true }).click();
      await revPromise;
      await expect(customerPage.getByText('Đã xác nhận vị trí cứu hộ')).toBeVisible({
        timeout: 15_000,
      });
      await customerPage.getByRole('button', { name: /Tiếp tục/i }).click();

      await customerPage.getByLabel(/Hãng xe/i).fill('Honda');
      await customerPage.getByLabel(/Dòng xe/i).fill('Air Blade');
      await customerPage.getByLabel(/Mô tả sự cố/i).fill('Phase 07 natural JWT expiry chat test');

      const createPromise = customerPage.waitForResponse(
        (res) => res.url().endsWith('/api/bookings') && res.request().method() === 'POST',
      );
      await customerPage.getByRole('button', { name: 'Gửi yêu cầu cứu hộ' }).click();
      const booking = (await (await createPromise).json()) as { id: string };

      runFixtureCmd('provider-accept-offer', PROVIDER_EMAIL, booking.id);
      runFixtureCmd('select-offer', CUSTOMER_EMAIL, booking.id);
      await customerPage.reload();
      await expect(customerPage.getByText('Đang chờ thợ xuất phát')).toBeVisible({
        timeout: 15_000,
      });

      const refreshPromise = customerPage.waitForResponse(
        (res) => res.url().includes('/api/auth/refresh') && res.request().method() === 'POST',
        { timeout: 35_000 },
      );

      let wsCount = 0;
      customerPage.on('websocket', (ws) => {
        if (ws.url().includes('/ws')) {
          wsCount += 1;
        }
      });

      // Open chat panel on Customer side and log Provider in separately
      await customerPage.getByRole('button', { name: /Trò chuyện với thợ/i }).click();
      const custChat = customerPage.getByRole('dialog', { name: 'Khung trò chuyện cứu hộ' });
      await expect(custChat).toBeVisible();

      await providerPage.goto('/login');
      await providerPage.getByLabel(/Email/i).fill(PROVIDER_EMAIL);
      await providerPage.getByPlaceholder('Nhập mật khẩu').fill(PASSWORD);
      await providerPage.getByRole('button', { name: 'Đăng nhập' }).click();
      await expect(providerPage).toHaveURL(/\/provider$/);
      await providerPage.goto(`/provider/bookings/${booking.id}`);
      await providerPage.getByRole('button', { name: /Trò chuyện với khách/i }).click();
      const provChat = providerPage.getByRole('dialog', { name: 'Khung trò chuyện cứu hộ' });
      await expect(provChat).toBeVisible();

      const refreshRes = await refreshPromise;
      expect(refreshRes.status()).toBe(200);
      await expect(custChat.getByText(/Kết nối realtime gián đoạn|Đang ngoại tuyến/)).toHaveCount(
        0,
        {
          timeout: 15_000,
        },
      );
      expect(wsCount).toBeGreaterThanOrEqual(1);

      // Provider sends chat message AFTER Customer JWT naturally expired & STOMP reconnected
      const postExpiryMsg = 'Tin nhan sau khi JWT het han tu nhien va reconnect';
      await provChat.getByLabel('Nội dung tin nhắn').fill(postExpiryMsg);
      await provChat.getByRole('button', { name: 'Gửi tin nhắn' }).click();
      await expect(custChat.getByText(postExpiryMsg)).toBeVisible({ timeout: 20_000 });
    } finally {
      await customerCtx.close();
      await providerCtx.close();
    }
  });
});
