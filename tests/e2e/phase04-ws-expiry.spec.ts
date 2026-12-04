import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';

const PASSWORD = 'E2ePhase1@Password!';
const CUSTOMER_EMAIL = 'e2e.customer.phase1@motofix.test';
const PROVIDER_EMAIL = 'e2e.provider.phase1@motofix.test';

const ARTIFACT_DIR =
  'C:/Users/Admin/.gemini/antigravity/brain/dca07db2-2fde-4723-b247-93f1c5d99fcb';
const FIXTURE_TOOL_PATH = `${ARTIFACT_DIR}/scratch/FixtureTool.java`;
const PG_JAR_PATH =
  'C:\\Users\\Admin\\.m2\\repository\\org\\postgresql\\postgresql\\42.7.13\\postgresql-42.7.13.jar';

function runFixtureCmd(...args: string[]): string {
  return execFileSync(
    'java',
    ['-Djava.net.preferIPv4Stack=true', '-cp', PG_JAR_PATH, FIXTURE_TOOL_PATH, ...args],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  ).trim();
}

test.describe('Phase 04 LIVE – Natural JWT Expiry WebSocket Reconnect', () => {
  test.skip(
    process.env.E2E_WS_EXPIRY !== '1',
    'Requires Backend started with JWT_EXPIRATION=15000 (E2E_WS_EXPIRY=1)',
  );

  test('naturally expired JWT closes STOMP socket, triggers refresh token & reconnects with restored subscription', async ({
    context,
    page,
  }) => {
    test.setTimeout(90_000);
    runFixtureCmd('delete-fixture-bookings', CUSTOMER_EMAIL);
    runFixtureCmd('setup-provider-candidate', PROVIDER_EMAIL, '10.768', '106.685', '10');

    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 10.7629, longitude: 106.6821 });

    await page.goto('/login');
    await page.getByLabel(/Email/i).fill(CUSTOMER_EMAIL);
    await page.getByPlaceholder('Nhập mật khẩu').fill(PASSWORD);
    await page.getByRole('button', { name: 'Đăng nhập' }).click();
    await expect(page).toHaveURL(/\/customer$/);

    await page.getByRole('button', { name: 'Yêu cầu cứu hộ' }).click();
    const revPromise = page.waitForResponse(
      (res) =>
        res.url().includes('api.mapbox.com/search/geocode/v6/reverse') && res.status() === 200,
    );
    await page.getByRole('button', { name: 'Vị trí hiện tại', exact: true }).click();
    await revPromise;
    await expect(page.getByText('Đã xác nhận vị trí cứu hộ')).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: /Tiếp tục/i }).click();

    await page.getByLabel(/Hãng xe/i).fill('Honda');
    await page.getByLabel(/Dòng xe/i).fill('Winner X');
    await page.getByLabel(/Mô tả sự cố/i).fill('Natural JWT expiry WS test');

    const createPromise = page.waitForResponse(
      (res) => res.url().endsWith('/api/bookings') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Gửi yêu cầu cứu hộ' }).click();
    const created = (await (await createPromise).json()) as { id: string };

    await expect(page).toHaveURL(new RegExp(`/customer/bookings/${created.id}$`));
    await expect(page.getByText(/Đang đồng bộ dự phòng/)).toHaveCount(0, { timeout: 10_000 });

    const refreshPromise = page.waitForResponse(
      (res) => res.url().includes('/api/auth/refresh') && res.request().method() === 'POST',
      { timeout: 30_000 },
    );

    let wsReconnectCount = 0;
    page.on('websocket', (ws) => {
      if (ws.url().includes('/ws')) {
        wsReconnectCount += 1;
      }
    });

    // Wait for natural JWT expiry (15s TTL + up to 5s scheduler check on Backend StompAuthChannelInterceptor)
    const refreshRes = await refreshPromise;
    expect(refreshRes.status()).toBe(200);

    // Wait briefly for new STOMP connection to establish and resubscribe before provider accepts offer
    await expect(page.getByText(/Đang đồng bộ dự phòng/)).toHaveCount(0, { timeout: 15_000 });
    expect(wsReconnectCount).toBeGreaterThanOrEqual(1);

    // Provider accepts offer AFTER natural expiry + reconnect -> verifies restored subscription / refetch
    runFixtureCmd('provider-accept-offer', PROVIDER_EMAIL, created.id);
    await expect(page.getByText('Gara E2E MotoFix')).toBeVisible({ timeout: 15_000 });
  });
});
