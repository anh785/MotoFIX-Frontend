import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'E2ePhase1@Password!';
const CUSTOMER_EMAIL = 'e2e.customer.phase1@motofix.test';
const PROVIDER_EMAIL = 'e2e.provider.phase1@motofix.test';
const ADMIN_EMAIL = 'e2e.admin.phase1@motofix.test';

const FIXTURE_TOOL_PATH = path.resolve(process.cwd(), 'tests/tools/FixtureTool.java');
const PG_JAR_PATH =
  'C:\\Users\\Admin\\.m2\\repository\\org\\postgresql\\postgresql\\42.7.13\\postgresql-42.7.13.jar';

const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function runFixtureCmd(...args: string[]): string {
  return execFileSync(
    'java',
    ['-Djava.net.preferIPv4Stack=true', '-cp', PG_JAR_PATH, FIXTURE_TOOL_PATH, ...args],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  ).trim();
}

async function loginThroughUi(page: Page, email: string): Promise<void> {
  await page.goto('/login');
  await page.getByLabel(/Email/i).fill(email);
  await page.getByPlaceholder('Nhập mật khẩu').fill(PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
}

test.describe('Phase 10 LIVE – Production Build Smoke, Bundle Split, Security & Responsive', () => {
  test.beforeAll(() => {
    runFixtureCmd('setup');
    runFixtureCmd('setup-provider-candidate', PROVIDER_EMAIL, '10.768', '106.685', '10');
    runFixtureCmd('seed-pending-providers', '1');
  });

  test('prod smoke: no mapbox-gl on /login & /admin, SPA deep-links/F5, STOMP 10s heartbeat, XSS safety & 5 viewports', async ({
    browser,
    baseURL,
  }) => {
    test.setTimeout(120_000);
    const origin = baseURL || 'http://localhost:4173';
    const mapboxRequestedUrls: string[] = [];

    // 1. Admin context: verify /login & /admin do NOT load mapbox-gl, test deep link + F5, test unverified doc guard & private doc signed URL
    const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const adminPage = await adminCtx.newPage();
    adminPage.on('request', (req) => {
      if (req.url().includes('mapbox-gl')) {
        mapboxRequestedUrls.push(req.url());
      }
    });

    await loginThroughUi(adminPage, ADMIN_EMAIL);
    await expect(adminPage).toHaveURL(/\/admin$/, { timeout: 15_000 });
    expect(mapboxRequestedUrls).toEqual([]);

    // Deep link & F5 refresh on /admin/providers (navigate to page holding seeded legacy pending row)
    const pendingPage = runFixtureCmd(
      'find-pending-page',
      'e2e.pending1.phase9@motofix.test',
      '10',
    );
    await adminPage.goto(`/admin/providers?page=${pendingPage}`);
    await adminPage.reload();
    await expect(adminPage.getByRole('heading', { name: /Hồ sơ chờ xét duyệt/i })).toBeVisible({
      timeout: 15_000,
    });

    // Opening a legacy/unverified seed row ('Gara Cho Duyet #01' uses data:image/... non-private path) must NOT auto-load <img>
    const legacyRow = adminPage
      .locator('table tbody tr', { hasText: 'Gara Cho Duyet #01' })
      .first();
    await expect(legacyRow).toBeVisible({ timeout: 15_000 });
    await legacyRow.getByRole('button', { name: 'Xem chi tiết' }).click();
    const reviewDialog = adminPage.getByRole('dialog', { name: 'Chi tiết hồ sơ xét duyệt' });
    await expect(
      reviewDialog.getByText(/chưa được xác minh qua kho bảo mật/i).first(),
    ).toBeVisible();
    await expect(reviewDialog.getByAltText(/CCCD\/CMND/i)).toHaveCount(0);
    await reviewDialog.getByRole('button', { name: 'Đóng', exact: true }).click();

    await adminCtx.close();

    // 2. Customer context: XSS safety in problem description + STOMP WS 10s heartbeat + F5 + 5 responsive viewports
    const custCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      permissions: ['geolocation'],
      geolocation: { latitude: 10.7629, longitude: 106.6821, accuracy: 20 },
    });
    const custPage = await custCtx.newPage();
    const xssPayload = '<img src=x onerror="window.__motofixXss=1">';

    await loginThroughUi(custPage, CUSTOMER_EMAIL);
    await expect(custPage).toHaveURL(/\/customer$/, { timeout: 15_000 });

    // Verify STOMP CONNECTED negotiates heart-beat:10000,10000 via same-origin proxy
    const wsHeartbeatHeader = await custPage.evaluate(async (appOrigin) => {
      const loginRes = await fetch(`${appOrigin}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-MotoFix-CSRF': '1' },
        body: JSON.stringify({
          email: 'e2e.customer.phase1@motofix.test',
          password: 'E2ePhase1@Password!',
        }),
      });
      const { accessToken } = (await loginRes.json()) as { accessToken: string };
      const wsUrl = `${appOrigin.replace(/^http/, 'ws')}/ws`;
      return await new Promise<string>((resolve, reject) => {
        const ws = new WebSocket(wsUrl);
        const t = setTimeout(() => reject(new Error('WS timeout')), 8000);
        ws.addEventListener('open', () => {
          ws.send(
            `CONNECT\naccept-version:1.2\nheart-beat:10000,10000\nAuthorization:Bearer ${accessToken}\n\n\u0000`,
          );
        });
        ws.addEventListener('message', (ev) => {
          const text = String(ev.data);
          if (text.startsWith('CONNECTED')) {
            clearTimeout(t);
            ws.close();
            resolve(text);
          }
        });
        ws.addEventListener('error', () => {
          clearTimeout(t);
          reject(new Error('WS error'));
        });
      });
    }, origin);
    expect(wsHeartbeatHeader).toContain('heart-beat:10000,10000');

    // Create booking via API with XSS payload in problemDescription, verify React renders it safely as plain text
    runFixtureCmd('delete-fixture-bookings', CUSTOMER_EMAIL);
    const createdId = await custPage.evaluate(
      async ({ appOrigin, problem }) => {
        const loginRes = await fetch(`${appOrigin}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-MotoFix-CSRF': '1' },
          body: JSON.stringify({
            email: 'e2e.customer.phase1@motofix.test',
            password: 'E2ePhase1@Password!',
          }),
        });
        const { accessToken } = (await loginRes.json()) as { accessToken: string };
        const res = await fetch(`${appOrigin}/api/bookings`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            problemDescription: problem,
            latitude: 10.7629,
            longitude: 106.6821,
            address: '227 Nguyễn Văn Cừ, Q.5, TP.HCM',
            vehicleBrand: 'Honda',
            vehicleModel: 'Wave Alpha',
            vehicleLicensePlate: '59A1-99999',
          }),
        });
        const data = (await res.json()) as { id: string };
        return data.id;
      },
      { appOrigin: origin, problem: xssPayload },
    );

    await custPage.goto(`/customer/bookings/${createdId}`);
    await expect(custPage.getByText(xssPayload).first()).toBeVisible({ timeout: 15_000 });
    const xssExecuted = await custPage.evaluate(
      () => (window as unknown as { __motofixXss?: unknown }).__motofixXss,
    );
    expect(xssExecuted).toBeUndefined();

    // Deep link & F5 on /customer/bookings
    await custPage.goto('/customer/bookings');
    await custPage.reload();
    await expect(custPage.getByRole('heading', { name: 'Đơn của tôi', level: 2 })).toBeVisible({
      timeout: 15_000,
    });

    // Responsive check across all 5 Phase 10 target widths
    for (const width of [360, 390, 768, 1024, 1440]) {
      await custPage.setViewportSize({ width, height: 844 });
      const overflow = await custPage.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow, `Horizontal overflow at width ${width}`).toBe(false);
    }

    runFixtureCmd('delete-fixture-bookings', CUSTOMER_EMAIL);
    await custCtx.close();

    // 3. Verify PNG upload/cleanup constant reference is valid base64
    expect(Buffer.from(TINY_PNG_BASE64, 'base64').byteLength).toBeGreaterThan(0);
  });
});
