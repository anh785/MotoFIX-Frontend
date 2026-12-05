import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'E2ePhase1@Password!';
const CUSTOMER_EMAIL = 'e2e.customer.phase1@motofix.test';
const PROVIDER_EMAIL = 'e2e.provider.phase1@motofix.test';
const DUAL_EMAIL = 'e2e.dual.phase2@motofix.test';

const ARTIFACT_DIR =
  'C:/Users/Admin/.gemini/antigravity/brain/dca07db2-2fde-4723-b247-93f1c5d99fcb';
const MEDIA_LOG_PATH = `${ARTIFACT_DIR}/scratch/e2e-uploaded-media.json`;
const FIXTURE_TOOL_PATH = path.resolve(process.cwd(), 'tests/tools/FixtureTool.java');
const PG_JAR_PATH =
  'C:\\Users\\Admin\\.m2\\repository\\org\\postgresql\\postgresql\\42.7.13\\postgresql-42.7.13.jar';

const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

function runFixtureCmd(...args: string[]): string {
  return execFileSync(
    'java',
    ['-Djava.net.preferIPv4Stack=true', '-cp', PG_JAR_PATH, FIXTURE_TOOL_PATH, ...args],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  ).trim();
}

function recordUploadedMedia(
  items: Array<{ url?: string; type?: string; objectPath?: string; mediaType?: string }>,
) {
  let existing: Array<{ bucket: string; objectPath: string; url: string; type: string }> = [];
  if (fs.existsSync(MEDIA_LOG_PATH)) {
    try {
      existing = JSON.parse(fs.readFileSync(MEDIA_LOG_PATH, 'utf8'));
    } catch {
      existing = [];
    }
  }
  for (const item of items) {
    if (item.objectPath && item.objectPath.startsWith('provider-documents/')) {
      const objectPath = item.objectPath.slice('provider-documents/'.length);
      if (!existing.some((e) => e.bucket === 'provider-documents' && e.objectPath === objectPath)) {
        existing.push({
          bucket: 'provider-documents',
          objectPath,
          url: item.objectPath,
          type: item.mediaType ?? item.type ?? 'IMAGE',
        });
      }
      continue;
    }
    const url = item.url ?? '';
    const marker = '/storage/v1/object/public/';
    const idx = url.indexOf(marker);
    if (idx !== -1) {
      const rel = url.slice(idx + marker.length);
      const slash = rel.indexOf('/');
      if (slash !== -1) {
        const bucket = rel.slice(0, slash);
        const objectPath = rel.slice(slash + 1);
        if (!existing.some((e) => e.bucket === bucket && e.objectPath === objectPath)) {
          existing.push({ bucket, objectPath, url, type: item.type ?? 'IMAGE' });
        }
      }
    }
  }
  fs.mkdirSync(path.dirname(MEDIA_LOG_PATH), { recursive: true });
  fs.writeFileSync(MEDIA_LOG_PATH, JSON.stringify(existing, null, 2), 'utf8');
}

async function loginThroughUi(page: Page, email: string, password = PASSWORD) {
  await page.goto('/login');
  await page.getByLabel(/Email/i).fill(email);
  await page.getByPlaceholder('Nhập mật khẩu').fill(password);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
}

async function createCustomerBookingViaUi(
  page: Page,
  vehicleBrand: string,
  vehicleModel: string,
  problem: string,
) {
  await page.getByRole('button', { name: 'Yêu cầu cứu hộ' }).click();
  await expect(page).toHaveURL(/\/customer\/rescue$/);

  const gpsRevPromise = page.waitForResponse(
    (res) => res.url().includes('api.mapbox.com/search/geocode/v6/reverse') && res.status() === 200,
  );
  await page.getByRole('button', { name: 'Vị trí hiện tại', exact: true }).click();
  await gpsRevPromise;
  await expect(page.getByText('Đã xác nhận vị trí cứu hộ')).toBeVisible({ timeout: 15_000 });

  await page.getByRole('button', { name: /Tiếp tục/i }).click();
  await expect(page).toHaveURL(/\/customer\/rescue\/details$/);

  await page.getByLabel(/Hãng xe/i).fill(vehicleBrand);
  await page.getByLabel(/Dòng xe/i).fill(vehicleModel);
  await page.getByLabel(/Mô tả sự cố/i).fill(problem);

  const createPromise = page.waitForResponse(
    (res) => res.url().endsWith('/api/bookings') && res.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Gửi yêu cầu cứu hộ' }).click();
  const res = await createPromise;
  expect(res.status()).toBe(201);
  const json = (await res.json()) as { id: string };
  await expect(page).toHaveURL(new RegExp(`/customer/bookings/${json.id}$`));
  return json.id;
}

test.describe('Phase 05 LIVE – Provider Profile, GPS Online/Offline & Two-Context Offers E2E', () => {
  test.beforeEach(() => {
    runFixtureCmd('delete-fixture-bookings', CUSTOMER_EMAIL);
  });

  test('provider registration, PENDING guard, Admin reject -> resubmit -> Admin approve & role switch', async ({
    context,
  }) => {
    test.setTimeout(90_000);
    const regEmail = `e2e.provreg.${Date.now()}@motofix.test`;
    const regPhone = `098${String(Date.now()).slice(-7)}`;

    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 10.768, longitude: 106.685, accuracy: 15 });
    const page = await context.newPage();

    // Register a fresh customer so standard fixture roles remain clean
    await page.goto('/register');
    await page.getByLabel(/Họ và tên/i).fill('Nguyễn Thợ Mới');
    await page.getByLabel(/Email/i).fill(regEmail);
    await page.getByLabel(/Số điện thoại/i).fill(regPhone);
    await page.getByLabel('Mật khẩu*', { exact: true }).fill(PASSWORD);
    await page.getByLabel(/Xác nhận mật khẩu/i).fill(PASSWORD);
    await page.getByRole('button', { name: 'Đăng ký tài khoản' }).click();
    await expect(page).toHaveURL(/\/login$/);

    await loginThroughUi(page, regEmail);
    await expect(page).toHaveURL(/\/customer$/, { timeout: 15_000 });

    // Customer cannot access /provider routes before approval
    await page.goto('/provider');
    await expect(page).not.toHaveURL(/\/provider$/);

    await page.goto('/customer/account');
    await page.getByRole('link', { name: /Đăng ký làm thợ sửa xe/i }).click();
    await expect(page).toHaveURL(/\/customer\/provider-register$/);

    await page.getByLabel(/Tên cơ sở/i).fill('Tiệm Sửa Xe Minh Phát');

    // Upload real verification document image via private /api/providers/documents
    const docMediaPromise = page.waitForResponse(
      (res) => res.url().includes('/api/providers/documents') && res.request().method() === 'POST',
    );
    await page.locator('#provider-id-doc').setInputFiles({
      name: 'cccd-front.png',
      mimeType: 'image/png',
      buffer: Buffer.from(TINY_PNG_BASE64, 'base64'),
    });
    const docRes = await docMediaPromise;
    expect(docRes.status()).toBe(200);
    const uploadedDoc = (await docRes.json()) as { objectPath: string; mediaType: string };
    expect(uploadedDoc.objectPath).toMatch(/^provider-documents\//);
    recordUploadedMedia([uploadedDoc]);

    // Pick location via real GPS + Mapbox reverse geocoding
    const gpsRevPromise = page.waitForResponse(
      (res) =>
        res.url().includes('api.mapbox.com/search/geocode/v6/reverse') && res.status() === 200,
    );
    await page.getByRole('button', { name: 'GPS', exact: true }).click();
    await gpsRevPromise;
    await expect(page.getByText(/Tọa độ cơ sở:/i)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('textbox', { name: 'Địa chỉ cơ sở*' })).not.toHaveValue('', {
      timeout: 10_000,
    });

    const regSubmitPromise = page.waitForResponse(
      (res) => res.url().endsWith('/api/providers/register') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Gửi hồ sơ đăng ký thợ' }).click();
    expect((await regSubmitPromise).status()).toBe(201);
    await expect(page.getByText('Đang chờ duyệt')).toBeVisible();

    // Real Admin rejects via Backend API -> Customer sees REJECTED reason and resubmits
    runFixtureCmd('reject-provider', regEmail, 'Anh CCCD chua ro net');
    await page.reload();
    await expect(page.getByText('Bị từ chối')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/Anh CCCD chua ro net/)).toBeVisible();

    await page.getByLabel(/Tên cơ sở/i).fill('Tiệm Sửa Xe Minh Phát Pro');
    await page.getByRole('button', { name: 'Lưu và gửi duyệt lại' }).click();
    const confirmDialog = page.getByRole('dialog');
    await expect(confirmDialog).toBeVisible();
    await confirmDialog.getByRole('button', { name: 'Xác nhận cập nhật' }).click();

    await expect(page.getByText('Đang chờ duyệt')).toBeVisible({ timeout: 10_000 });

    // Real Admin approves -> refresh picks up PROVIDER role -> RoleSwitchCard switches to /provider
    runFixtureCmd('approve-provider', regEmail);
    await page.reload();
    await expect(page.getByText('Đã phê duyệt')).toBeVisible({ timeout: 10_000 });

    await page.goto('/customer/account');
    await expect(page.getByText('Đã duyệt')).toBeVisible();
    await page.getByRole('button', { name: 'Sang chế độ Thợ' }).click();
    await expect(page).toHaveURL(/\/provider$/, { timeout: 15_000 });

    await expect(page.locator('body')).toHaveAttribute('data-theme', 'provider');
  });

  test('two-context live Customer <-> Provider: GPS online, real WS OFFER_NEW -> accept -> Customer OFFER_ACCEPTED -> cancel -> reject -> PROVIDER_SELECTED', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    runFixtureCmd('setup-provider-candidate', PROVIDER_EMAIL, '10.768', '106.685', '10');

    // Two completely independent browser contexts (Provider uses desktop-like 650m GPS accuracy in dev)
    const providerCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      permissions: ['geolocation'],
      geolocation: { latitude: 10.768, longitude: 106.685, accuracy: 650 },
    });
    const customerCtx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      permissions: ['geolocation'],
      geolocation: { latitude: 10.7629, longitude: 106.6821, accuracy: 15 },
    });

    const providerPage = await providerCtx.newPage();
    const customerPage = await customerCtx.newPage();

    try {
      await loginThroughUi(providerPage, PROVIDER_EMAIL);
      await expect(providerPage).toHaveURL(/\/provider$/, { timeout: 15_000 });
      await expect(providerPage.getByText('Realtime: Đã kết nối')).toBeVisible({ timeout: 10_000 });

      const activeSwitch = providerPage.getByRole('switch', { name: 'Bật tắt nhận đơn' });
      await expect(activeSwitch).toHaveAttribute('aria-checked', 'true');

      // Toggle off then back ON via React UI to verify real 6-step GPS + PATCH /active flow
      await activeSwitch.click();
      await expect(activeSwitch).toHaveAttribute('aria-checked', 'false', { timeout: 10_000 });

      const gpsPutPromise = providerPage.waitForResponse(
        (res) =>
          res.url().endsWith('/api/providers/me/location') && res.request().method() === 'PUT',
      );
      const activePatchPromise = providerPage.waitForResponse(
        (res) =>
          res.url().endsWith('/api/providers/me/active') && res.request().method() === 'PATCH',
      );
      await activeSwitch.click();
      expect((await gpsPutPromise).status()).toBe(200);
      expect((await activePatchPromise).status()).toBe(200);
      await expect(activeSwitch).toHaveAttribute('aria-checked', 'true');
      await expect(providerPage.getByText(/GPS cập nhật lúc/i)).toBeVisible();

      // Login Customer in Context B and create Booking #1
      await loginThroughUi(customerPage, CUSTOMER_EMAIL);
      await expect(customerPage).toHaveURL(/\/customer$/, { timeout: 15_000 });
      await createCustomerBookingViaUi(
        customerPage,
        'Honda',
        'Lead',
        'Thủng săm bánh sau gần ĐH KHTN',
      );

      // Provider receives OFFER_NEW realtime WITHOUT F5
      await expect(providerPage.getByText('Honda Lead')).toBeVisible({ timeout: 15_000 });
      await expect(providerPage.getByText('Thủng săm bánh sau gần ĐH KHTN')).toBeVisible();

      await providerPage.screenshot({
        path: path.join(ARTIFACT_DIR, 'phase05-provider-home-desktop.png'),
        fullPage: true,
      });

      // Provider opens incoming offer detail (real Mapbox map) & accepts via 2-step form
      await providerPage
        .getByRole('link', { name: /Xem chi tiết/i })
        .first()
        .click();
      await expect(providerPage).toHaveURL(/\/provider\/offers\/[a-f0-9-]+$/i);
      await expect(providerPage.locator('.mapboxgl-canvas')).toBeVisible({ timeout: 20_000 });
      await expect(providerPage.getByText('Honda Lead')).toBeVisible();

      await providerPage.waitForTimeout(800);
      await providerPage.screenshot({
        path: path.join(ARTIFACT_DIR, 'phase05-provider-offer-detail-desktop.png'),
        fullPage: true,
      });

      await providerPage.getByRole('button', { name: /Đồng ý/i }).click();
      await providerPage.getByLabel(/Giá từ/i).fill('150000');
      await providerPage.getByLabel(/Giá đến/i).fill('300000');
      await providerPage.getByLabel(/Thời gian dự kiến đến/i).fill('12');
      await providerPage.getByLabel(/Ghi chú/i).fill('Mang sẵn ruột xe và bơm điện');

      const acceptPromise = providerPage.waitForResponse(
        (res) => res.url().includes('/offer/accept') && res.request().method() === 'POST',
      );
      await providerPage.getByRole('button', { name: 'Xác nhận đồng ý' }).click();
      expect((await acceptPromise).status()).toBe(200);
      await expect(providerPage).toHaveURL(/\/provider\/accepted-offers\/[a-f0-9-]+$/i);
      await expect(providerPage.getByText('Đã đồng ý nhận yêu cầu')).toBeVisible();

      // Customer sees Provider info, price range & ETA realtime WITHOUT F5
      await expect(customerPage.getByText('Gara E2E MotoFix')).toBeVisible({ timeout: 15_000 });
      await expect(customerPage.getByText(/150\.000 đ/)).toBeVisible();
      await expect(customerPage.getByText(/Thợ dự kiến: 12 phút/)).toBeVisible();

      // Check Provider Bookings shows accepted offer waiting for customer selection
      await providerPage.goto('/provider/bookings');
      await expect(providerPage.getByText('Đang chờ khách chọn thợ')).toBeVisible();
      await expect(providerPage.getByText('Honda Lead')).toBeVisible();

      // Customer cancels Booking #1 -> Provider syncs OFFER_EXPIRED automatically
      await customerPage.getByRole('button', { name: 'Hủy đơn' }).click();
      await customerPage
        .getByRole('dialog')
        .getByRole('button', { name: 'Xác nhận hủy đơn' })
        .click();
      await expect(customerPage).toHaveURL(/\/customer$/, { timeout: 10_000 });

      await expect(providerPage.getByText('Bạn chưa có đơn đang làm')).toBeVisible({
        timeout: 15_000,
      });

      // Create Booking #2 -> Provider rejects via React UI
      await providerPage.goto('/provider');
      await createCustomerBookingViaUi(customerPage, 'Yamaha', 'Sirius', 'Đứt dây ga giữa đường');
      await expect(providerPage.getByText('Yamaha Sirius')).toBeVisible({ timeout: 15_000 });
      await providerPage
        .getByRole('link', { name: /Xem chi tiết/i })
        .first()
        .click();
      await expect(providerPage).toHaveURL(/\/provider\/offers\/[a-f0-9-]+$/i);

      await providerPage.getByRole('button', { name: 'Từ chối' }).click();
      const rejectDialog = providerPage.getByRole('dialog');
      await expect(rejectDialog).toBeVisible();
      await rejectDialog.getByLabel(/Ghi chú từ chối/i).fill('Đang bận xử lý ca khác');
      const rejectPromise = providerPage.waitForResponse(
        (res) => res.url().includes('/offer/reject') && res.request().method() === 'POST',
      );
      await rejectDialog.getByRole('button', { name: 'Xác nhận từ chối' }).click();
      expect((await rejectPromise).status()).toBe(200);
      await expect(providerPage).toHaveURL(/\/provider$/);
      await expect(providerPage.getByText('Yamaha Sirius')).toHaveCount(0);

      // Customer cancels Booking #2 and creates Booking #3 -> Provider accepts -> Customer selects -> Provider receives PROVIDER_SELECTED realtime
      await customerPage.getByRole('button', { name: 'Hủy đơn' }).click();
      await customerPage
        .getByRole('dialog')
        .getByRole('button', { name: 'Xác nhận hủy đơn' })
        .click();
      await expect(customerPage).toHaveURL(/\/customer$/, { timeout: 10_000 });

      const booking3Id = await createCustomerBookingViaUi(
        customerPage,
        'Honda',
        'Winner X',
        'Hư bugi không nổ máy',
      );
      await expect(providerPage.getByText('Honda Winner X')).toBeVisible({ timeout: 15_000 });
      await providerPage
        .getByRole('link', { name: /Xem chi tiết/i })
        .first()
        .click();
      await providerPage.getByRole('button', { name: /Đồng ý/i }).click();
      const acc3Promise = providerPage.waitForResponse(
        (res) => res.url().includes('/offer/accept') && res.request().method() === 'POST',
      );
      await providerPage.getByRole('button', { name: 'Xác nhận đồng ý' }).click();
      expect((await acc3Promise).status()).toBe(200);

      // Simulate customer selection via Backend API -> Provider gets PROVIDER_SELECTED WS -> Đơn của tôi shows active job
      runFixtureCmd('select-offer', CUSTOMER_EMAIL, booking3Id);
      await expect(providerPage.getByText(/Khách hàng đã chọn bạn/i).first()).toBeVisible({
        timeout: 15_000,
      });

      await providerPage.goto('/provider/bookings');
      await expect(providerPage.getByText('CÔNG VIỆC ĐANG ĐƯỢC PHÂN CÔNG')).toBeVisible({
        timeout: 10_000,
      });
      await expect(providerPage.getByText('Honda Winner X')).toBeVisible();

      await providerPage.screenshot({
        path: path.join(ARTIFACT_DIR, 'phase05-provider-bookings-desktop.png'),
        fullPage: true,
      });
    } finally {
      await providerCtx.close();
      await customerCtx.close();
    }
  });

  test('GPS accuracy guard, cross-provider 404 isolation, multi-tab offline sync, responsive (360-1440px) & V12 screenshots', async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    runFixtureCmd('setup-provider-candidate', PROVIDER_EMAIL, '10.768', '106.685', '10');

    // 1. Low accuracy GPS (> 1000m in dev) prevents going online
    const badGpsCtx = await browser.newContext();
    const badGpsPage = await badGpsCtx.newPage();
    await badGpsPage.addInitScript(() => {
      Object.defineProperty(navigator, 'geolocation', {
        configurable: true,
        value: {
          getCurrentPosition: (ok: PositionCallback) => {
            ok({
              coords: {
                latitude: 10.768,
                longitude: 106.685,
                accuracy: 1250,
                altitude: null,
                altitudeAccuracy: null,
                heading: null,
                speed: null,
              },
              timestamp: Date.now(),
            } as GeolocationPosition);
          },
        },
      });
    });

    await loginThroughUi(badGpsPage, PROVIDER_EMAIL);
    await expect(badGpsPage).toHaveURL(/\/provider$/, { timeout: 15_000 });
    const sw = badGpsPage.getByRole('switch', { name: 'Bật tắt nhận đơn' });
    // Force toggle off then attempt back on with poor accuracy
    await sw.click();
    await expect(sw).toHaveAttribute('aria-checked', 'false', { timeout: 10_000 });
    await sw.click();
    await expect(badGpsPage.getByText(/vượt quá giới hạn 1000 m/i)).toBeVisible({
      timeout: 10_000,
    });
    await expect(sw).toHaveAttribute('aria-checked', 'false');
    await badGpsCtx.close();

    // 2. F5 restore online state, multi-tab offline sync, cross-provider 404 isolation, responsive & screenshots
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      permissions: ['geolocation'],
      geolocation: { latitude: 10.768, longitude: 106.685, accuracy: 15 },
    });
    const tab1 = await ctx.newPage();

    await loginThroughUi(tab1, PROVIDER_EMAIL);
    await expect(tab1).toHaveURL(/\/provider$/, { timeout: 15_000 });

    // Turn online cleanly first
    const sw1 = tab1.getByRole('switch', { name: 'Bật tắt nhận đơn' });
    await sw1.click();
    await expect(sw1).toHaveAttribute('aria-checked', 'true', { timeout: 10_000 });

    // F5 restores online state from Backend
    await tab1.reload();
    await expect(tab1.getByRole('switch', { name: 'Bật tắt nhận đơn' })).toHaveAttribute(
      'aria-checked',
      'true',
      { timeout: 10_000 },
    );

    // Multi-tab sync: toggling offline on Tab 1 syncs Tab 2
    const tab2 = await ctx.newPage();
    await tab2.goto('/provider');
    await expect(tab2.getByRole('switch', { name: 'Bật tắt nhận đơn' })).toHaveAttribute(
      'aria-checked',
      'true',
      { timeout: 10_000 },
    );
    await tab1.getByRole('switch', { name: 'Bật tắt nhận đơn' }).click();
    await expect(tab2.getByRole('switch', { name: 'Bật tắt nhận đơn' })).toHaveAttribute(
      'aria-checked',
      'false',
      { timeout: 10_000 },
    );
    await tab2.close();

    // Provider Account & Profile screenshots
    await tab1.goto('/provider/account');
    await expect(tab1.getByText('Hồ sơ thợ sửa xe')).toBeVisible();
    await expect(tab1.locator('main').getByText('E2E Provider Phase1')).toBeVisible({
      timeout: 10_000,
    });
    await tab1.screenshot({
      path: path.join(ARTIFACT_DIR, 'phase05-provider-account-desktop.png'),
      fullPage: true,
    });

    await tab1.goto('/provider/provider-profile');
    await expect(tab1.getByLabel(/Tên cơ sở/i)).toHaveValue('Gara E2E MotoFix');
    await tab1.waitForTimeout(800);
    await tab1.screenshot({
      path: path.join(ARTIFACT_DIR, 'phase05-provider-profile-desktop.png'),
      fullPage: true,
    });

    // Responsive check across all Provider Phase 05 pages + mobile screenshot
    for (const url of [
      '/provider',
      '/provider/bookings',
      '/provider/revenue',
      '/provider/account',
      '/provider/provider-profile',
    ]) {
      await tab1.goto(url);
      await expect(tab1.getByRole('button', { name: 'Đăng xuất' }).first()).toBeVisible({
        timeout: 15_000,
      });
      if (url === '/provider') {
        await expect(tab1.getByRole('switch', { name: 'Bật tắt nhận đơn' })).toBeVisible({
          timeout: 10_000,
        });
      }
      for (const width of [360, 390, 768, 1024, 1440]) {
        await tab1.setViewportSize({ width, height: 844 });
        const overflow = await tab1.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        );
        expect(overflow, `Horizontal overflow on ${url} at ${width}px`).toBe(false);
        if (url === '/provider' && width === 390) {
          await tab1.screenshot({
            path: path.join(ARTIFACT_DIR, 'phase05-provider-home-mobile.png'),
            fullPage: true,
          });
        }
      }
    }

    await ctx.close();

    // 3. Cross-provider 404 check: dual account switched to PROVIDER cannot open random/foreign offerId
    const dualCtx = await browser.newContext();
    const dualPage = await dualCtx.newPage();
    await loginThroughUi(dualPage, DUAL_EMAIL);
    await expect(dualPage).toHaveURL(/\/(customer|provider)$/, { timeout: 15_000 });
    if (dualPage.url().endsWith('/customer')) {
      await dualPage.goto('/customer/account');
      await dualPage.getByRole('button', { name: 'Sang chế độ Thợ' }).click();
      await expect(dualPage).toHaveURL(/\/provider$/);
    }
    await dualPage.goto('/provider/offers/00000000-0000-4000-8000-000000000099');
    await expect(dualPage.getByText('Yêu cầu cứu hộ không còn hiệu lực')).toBeVisible({
      timeout: 10_000,
    });
    await dualCtx.close();
  });
});
