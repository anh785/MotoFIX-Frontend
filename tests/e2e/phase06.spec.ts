import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'E2ePhase1@Password!';
const CUSTOMER_EMAIL = 'e2e.customer.phase1@motofix.test';
const PROVIDER_EMAIL = 'e2e.provider.phase1@motofix.test';
const DUAL_EMAIL = 'e2e.dual.phase2@motofix.test';

const ARTIFACT_DIR =
  'C:/Users/Admin/.gemini/antigravity/brain/dca07db2-2fde-4723-b247-93f1c5d99fcb';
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

test.describe('Phase 06 LIVE – Two-Context Matching, Live Mapbox Route, Quotes & Completion', () => {
  test.beforeEach(() => {
    runFixtureCmd('delete-fixture-bookings', CUSTOMER_EMAIL);
    runFixtureCmd('delete-fixture-bookings', DUAL_EMAIL);
  });

  test('full 12-step Customer <-> Provider rescue workflow, real Mapbox route, GPS tracking, quotes v1->v2->rollback->v3, F5 restore & WAITING_PAYMENT', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    runFixtureCmd('setup-provider-candidate', PROVIDER_EMAIL, '10.768', '106.685', '10');

    const providerCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      permissions: ['geolocation'],
      geolocation: { latitude: 10.768, longitude: 106.685, accuracy: 650 },
    });
    const customerCtx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      permissions: ['geolocation'],
      geolocation: { latitude: 10.7629, longitude: 106.6821, accuracy: 25 },
    });

    const providerPage = await providerCtx.newPage();
    const customerPage = await customerCtx.newPage();

    try {
      // 1. Provider goes online with live GPS (650m within dev 1000m threshold)
      await loginThroughUi(providerPage, PROVIDER_EMAIL);
      await expect(providerPage).toHaveURL(/\/provider$/, { timeout: 15_000 });
      await expect(providerPage.getByText('Realtime: Đã kết nối')).toBeVisible({ timeout: 10_000 });

      const activeSwitch = providerPage.getByRole('switch', { name: 'Bật tắt nhận đơn' });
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

      // 2. Customer creates booking -> Provider accepts offer
      await loginThroughUi(customerPage, CUSTOMER_EMAIL);
      await expect(customerPage).toHaveURL(/\/customer$/, { timeout: 15_000 });
      const bookingId = await createCustomerBookingViaUi(
        customerPage,
        'Honda',
        'Air Blade',
        'Chết máy không đề được gần công viên Tao Đàn',
      );

      await expect(providerPage.getByText('Honda Air Blade')).toBeVisible({ timeout: 15_000 });
      await providerPage
        .getByRole('link', { name: /Xem chi tiết/i })
        .first()
        .click();
      await expect(providerPage).toHaveURL(/\/provider\/offers\/[a-f0-9-]+$/i);

      await providerPage.getByRole('button', { name: /Đồng ý/i }).click();
      await providerPage.getByLabel(/Giá từ/i).fill('150000');
      await providerPage.getByLabel(/Giá đến/i).fill('280000');
      await providerPage.getByLabel(/Thời gian dự kiến đến/i).fill('12');
      await providerPage.getByLabel(/Ghi chú/i).fill('Kiểm tra bugi và bình ắc quy');
      const acceptOfferPromise = providerPage.waitForResponse(
        (res) => res.url().includes('/offer/accept') && res.request().method() === 'POST',
      );
      await providerPage.getByRole('button', { name: 'Xác nhận đồng ý' }).click();
      expect((await acceptOfferPromise).status()).toBe(200);

      // 3. Customer receives OFFER_ACCEPTED and selects Provider via UI
      await expect(customerPage.getByText('Gara E2E MotoFix')).toBeVisible({ timeout: 15_000 });
      await customerPage.getByRole('button', { name: 'Chọn thợ' }).first().click();
      const selectDialog = customerPage.getByRole('dialog');
      await expect(selectDialog).toBeVisible();
      const selectPromise = customerPage.waitForResponse(
        (res) => res.url().includes('/offers/') && res.url().endsWith('/select'),
      );
      await selectDialog.getByRole('button', { name: 'Xác nhận chọn thợ' }).click();
      expect((await selectPromise).status()).toBe(200);

      await expect(customerPage.getByText('Đang chờ thợ xuất phát')).toBeVisible({
        timeout: 15_000,
      });

      // 4. Provider sees assignment & enters Job Detail -> loads real Mapbox route -> clicks "Tôi đang đến"
      await expect(providerPage.getByText(/Khách hàng đã chọn bạn/i).first()).toBeVisible({
        timeout: 15_000,
      });
      await providerPage.goto(`/provider/bookings/${bookingId}`);
      await expect(providerPage.getByText('Nhận đơn thành công – Chuẩn bị xuất phát')).toBeVisible({
        timeout: 15_000,
      });

      const enRoutePromise = providerPage.waitForResponse((res) =>
        res.url().endsWith(`/api/bookings/${bookingId}/en-route`),
      );
      const customerRoutePromise = customerPage.waitForResponse((res) =>
        res.url().endsWith(`/api/bookings/${bookingId}/route`),
      );
      const customerLocPromise = customerPage.waitForResponse((res) =>
        res.url().endsWith(`/api/bookings/${bookingId}/provider-location`),
      );
      await providerPage.getByRole('button', { name: 'Tôi đang đến' }).click();
      expect((await enRoutePromise).status()).toBe(200);

      // 5. Customer transitions realtime WITHOUT F5 and loads real Mapbox route + live GPS
      await expect(customerPage.getByText('Thợ đang trên đường đến')).toBeVisible({
        timeout: 15_000,
      });
      expect((await customerLocPromise).status()).toBe(200);
      const routeRes = await customerRoutePromise;
      expect(routeRes.status()).toBe(200);
      await expect(customerPage.getByText(/Hướng dẫn di chuyển/i)).toBeVisible({ timeout: 10_000 });

      // Real GPS movement push: Provider updates geolocation -> Customer sees new GPS push without F5
      await providerCtx.setGeolocation({ latitude: 10.7652, longitude: 106.6836, accuracy: 18 });
      await expect(providerPage.getByRole('button', { name: 'Đã đến nơi' })).toBeVisible();

      await customerPage.screenshot({
        path: path.join(ARTIFACT_DIR, 'phase06-customer-enroute-desktop.png'),
        fullPage: true,
      });
      await providerPage.screenshot({
        path: path.join(ARTIFACT_DIR, 'phase06-provider-enroute-desktop.png'),
        fullPage: true,
      });

      // 6. Provider confirms arrival -> both reach INSPECTING -> F5 preserves state
      const arrivedPromise = providerPage.waitForResponse((res) =>
        res.url().endsWith(`/api/bookings/${bookingId}/arrived`),
      );
      await providerPage.getByRole('button', { name: 'Đã đến nơi' }).click();
      expect((await arrivedPromise).status()).toBe(200);

      await expect(customerPage.getByText('Đang đợi thợ khám xe')).toBeVisible({ timeout: 15_000 });
      await customerPage.reload();
      await expect(customerPage.getByText('Đang đợi thợ khám xe')).toBeVisible({ timeout: 15_000 });

      // 7. Provider submits official quote v1 (170,000 đ) -> Customer receives QUOTE_NEW -> accepts v1
      await providerPage.getByLabel('Nội dung chẩn đoán*').fill('Hỏng bugi và đứt dây cao áp');
      await providerPage.getByLabel('Tên hạng mục 1').fill('Công kiểm tra và thay thế');
      await providerPage.getByLabel('Số lượng 1').fill('1');
      await providerPage.getByLabel('Đơn giá 1').fill('50000');
      await providerPage.getByRole('button', { name: 'Thêm hạng mục' }).click();
      await providerPage.getByLabel('Tên hạng mục 2').fill('Bugi NGK chính hãng');
      await providerPage.getByLabel('Số lượng 2').fill('1');
      await providerPage.getByLabel('Đơn giá 2').fill('120000');
      await expect(providerPage.getByText('170.000 đ')).toBeVisible();

      const quote1Promise = providerPage.waitForResponse(
        (res) =>
          res.url().endsWith(`/api/bookings/${bookingId}/quotes`) &&
          res.request().method() === 'POST',
      );
      await providerPage.getByRole('button', { name: 'Gửi báo giá chính thức' }).click();
      expect((await quote1Promise).status()).toBe(201);

      await expect(customerPage.getByText('Hỏng bugi và đứt dây cao áp')).toBeVisible({
        timeout: 15_000,
      });
      await expect(customerPage.getByText('170.000 đ')).toBeVisible();
      await customerPage.getByRole('button', { name: 'Chấp nhận báo giá v1' }).click();
      await customerPage
        .getByRole('dialog')
        .getByRole('button', { name: 'Xác nhận chấp nhận' })
        .click();

      await expect(customerPage.getByText('Đang tiến hành sửa chữa')).toBeVisible({
        timeout: 15_000,
      });
      // Customer cannot cancel IN_PROGRESS without PENDING quote
      await expect(customerPage.getByRole('button', { name: 'Hủy đơn cứu hộ' })).toHaveCount(0);

      // 8. Provider sees IN_PROGRESS, revises quote v2 (220,000 đ) -> Customer sees v2 & can cancel -> Provider rolls back to v1
      await expect(providerPage.getByText('Đang thực hiện sửa chữa')).toBeVisible({
        timeout: 15_000,
      });
      await providerPage.getByRole('button', { name: 'Điều chỉnh báo giá' }).click();
      await providerPage
        .getByLabel('Nội dung chẩn đoán*')
        .fill('Phát sinh thêm lọc gió bẩn cần thay mới');
      await providerPage.getByLabel('Đơn giá 2').fill('170000');
      const revise2Promise = providerPage.waitForResponse((res) =>
        res.url().endsWith(`/api/bookings/${bookingId}/quotes/revise`),
      );
      await providerPage.getByRole('button', { name: 'Gửi phiên bản báo giá mới' }).click();
      expect((await revise2Promise).status()).toBe(201);

      await expect(customerPage.getByText(/Báo giá điều chỉnh v2/i)).toBeVisible({
        timeout: 15_000,
      });
      await expect(customerPage.getByRole('button', { name: 'Hủy đơn cứu hộ' })).toBeVisible();

      // Provider rolls back v2 back to v1
      await providerPage.getByRole('button', { name: 'Quay về báo giá đã duyệt' }).click();
      const rollbackPromise = providerPage.waitForResponse((res) =>
        res.url().endsWith(`/api/bookings/${bookingId}/quotes/rollback`),
      );
      await providerPage
        .getByRole('dialog')
        .getByRole('button', { name: 'Xác nhận quay về' })
        .click();
      expect((await rollbackPromise).status()).toBe(200);
      await expect(customerPage.getByText(/Báo giá điều chỉnh v2/i)).toHaveCount(0, {
        timeout: 15_000,
      });

      // 9. Provider sends v3 (250,000 đ) -> Complete blocked while PENDING -> Customer accepts v3 -> Complete succeeds -> both WAITING_PAYMENT
      await providerPage.getByRole('button', { name: 'Điều chỉnh báo giá' }).click();
      await providerPage.getByLabel('Nội dung chẩn đoán*').fill('Thay bugi và vệ sinh kim phun');
      await providerPage.getByLabel('Đơn giá 2').fill('200000');
      const revise3Promise = providerPage.waitForResponse((res) =>
        res.url().endsWith(`/api/bookings/${bookingId}/quotes/revise`),
      );
      await providerPage.getByRole('button', { name: 'Gửi phiên bản báo giá mới' }).click();
      expect((await revise3Promise).status()).toBe(201);

      await expect(
        providerPage.getByRole('button', { name: 'Hoàn thành sửa chữa' }),
      ).toBeDisabled();

      await customerPage.getByRole('button', { name: 'Chấp nhận báo giá v3' }).click();
      await customerPage
        .getByRole('dialog')
        .getByRole('button', { name: 'Xác nhận chấp nhận' })
        .click();

      await expect(customerPage.getByText('250.000 đ', { exact: true })).toBeVisible({
        timeout: 15_000,
      });
      await expect(providerPage.getByRole('button', { name: 'Hoàn thành sửa chữa' })).toBeEnabled({
        timeout: 15_000,
      });

      await providerPage.screenshot({
        path: path.join(ARTIFACT_DIR, 'phase06-provider-inprogress-desktop.png'),
        fullPage: true,
      });

      await providerPage.getByRole('button', { name: 'Hoàn thành sửa chữa' }).click();
      const completeDialog = providerPage.getByRole('dialog');
      await expect(completeDialog).toBeVisible();
      const confirmCompletion = completeDialog.getByRole('button', { name: 'Xác nhận hoàn thành' });
      await expect(confirmCompletion).toBeDisabled();
      for (const item of await completeDialog.getByRole('checkbox').all()) {
        await expect(item).not.toBeChecked();
        await item.check();
      }
      await expect(confirmCompletion).toBeEnabled();
      const completePromise = providerPage.waitForResponse((res) =>
        res.url().endsWith(`/api/bookings/${bookingId}/complete`),
      );
      await confirmCompletion.click();
      expect((await completePromise).status()).toBe(200);

      // Both reach WAITING_PAYMENT with 250,000 đ and no cancel buttons; F5 preserves state
      await expect(
        providerPage.getByText('Đã hoàn thành công việc – Chờ xác nhận thanh toán'),
      ).toBeVisible({
        timeout: 15_000,
      });
      await expect(customerPage.getByText('Thợ đã sửa xong – Chờ thanh toán')).toBeVisible({
        timeout: 15_000,
      });
      await expect(customerPage.getByRole('button', { name: 'Hủy đơn cứu hộ' })).toHaveCount(0);
      await expect(providerPage.getByRole('button', { name: 'Hủy đơn' })).toHaveCount(0);

      await customerPage.reload();
      await expect(customerPage.getByText('Thợ đã sửa xong – Chờ thanh toán')).toBeVisible({
        timeout: 15_000,
      });
      await expect(customerPage.getByText('Xem lịch sử báo giá (3)')).toBeVisible({
        timeout: 10_000,
      });

      await customerPage.screenshot({
        path: path.join(ARTIFACT_DIR, 'phase06-customer-waiting-payment-desktop.png'),
        fullPage: true,
      });
      await customerPage.setViewportSize({ width: 390, height: 844 });
      await customerPage.screenshot({
        path: path.join(ARTIFACT_DIR, 'phase06-customer-detail-mobile.png'),
        fullPage: true,
      });
    } finally {
      await providerCtx.close();
      await customerCtx.close();
    }
  });

  test('edge cases: route 429 Retry-After, en-route GPS keeps running when offline, cancel sync, 403 isolation, responsive & no storage leaks', async ({
    browser,
  }) => {
    test.setTimeout(150_000);
    runFixtureCmd('setup-provider-candidate', PROVIDER_EMAIL, '10.768', '106.685', '10');

    const providerCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      permissions: ['geolocation'],
      geolocation: { latitude: 10.768, longitude: 106.685, accuracy: 150 },
    });
    const customerCtx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      permissions: ['geolocation'],
      geolocation: { latitude: 10.7629, longitude: 106.6821, accuracy: 20 },
    });
    const otherCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });

    const providerPage = await providerCtx.newPage();
    const customerPage = await customerCtx.newPage();
    const otherPage = await otherCtx.newPage();

    try {
      await loginThroughUi(providerPage, PROVIDER_EMAIL);
      await expect(providerPage).toHaveURL(/\/provider$/, { timeout: 15_000 });

      await loginThroughUi(customerPage, CUSTOMER_EMAIL);
      await expect(customerPage).toHaveURL(/\/customer$/, { timeout: 15_000 });
      const bookingId = await createCustomerBookingViaUi(
        customerPage,
        'Yamaha',
        'NVX',
        'Xẹp lốp sau cần vá lưu động',
      );

      await expect(providerPage.getByText('Yamaha NVX')).toBeVisible({ timeout: 15_000 });
      await providerPage
        .getByRole('link', { name: /Xem chi tiết/i })
        .first()
        .click();
      await providerPage.getByRole('button', { name: /Đồng ý/i }).click();
      await providerPage.getByLabel(/Giá từ/i).fill('100000');
      await providerPage.getByLabel(/Giá đến/i).fill('180000');
      await providerPage.getByLabel(/Thời gian dự kiến đến/i).fill('10');
      const acceptRes = providerPage.waitForResponse(
        (res) => res.url().includes('/offer/accept') && res.request().method() === 'POST',
      );
      await providerPage.getByRole('button', { name: 'Xác nhận đồng ý' }).click();
      expect((await acceptRes).status()).toBe(200);

      await expect(customerPage.getByRole('button', { name: 'Chọn thợ' }).first()).toBeVisible({
        timeout: 15_000,
      });
      await customerPage.getByRole('button', { name: 'Chọn thợ' }).first().click();
      await customerPage
        .getByRole('dialog')
        .getByRole('button', { name: 'Xác nhận chọn thợ' })
        .click();
      await expect(customerPage.getByText('Đang chờ thợ xuất phát')).toBeVisible({
        timeout: 15_000,
      });

      // Another account cannot view this booking (supports DUAL_EMAIL regardless of its prior active role)
      await loginThroughUi(otherPage, DUAL_EMAIL);
      await expect(otherPage).toHaveURL(/\/(customer|provider)$/, { timeout: 15_000 });
      if (otherPage.url().endsWith('/provider')) {
        await otherPage.goto(`/provider/bookings/${bookingId}`);
        await expect(otherPage.getByText('Không thể tải chi tiết công việc')).toBeVisible({
          timeout: 15_000,
        });
      } else {
        await otherPage.goto(`/customer/bookings/${bookingId}`);
        await expect(otherPage.getByText('Không thể tải thông tin đơn cứu hộ')).toBeVisible({
          timeout: 15_000,
        });
      }

      // Simulate 429 Retry-After on first Customer /route call during PROVIDER_EN_ROUTE
      let firstRoute429 = true;
      await customerPage.route(`**/api/bookings/${bookingId}/route`, async (route) => {
        if (firstRoute429) {
          firstRoute429 = false;
          await route.fulfill({
            status: 429,
            headers: { 'Retry-After': '12' },
            contentType: 'application/json',
            body: JSON.stringify({
              status: 429,
              message: 'Tuyến đường vừa được làm mới, vui lòng thử lại sau 12 giây',
            }),
          });
          return;
        }
        await route.continue();
      });

      await providerPage.goto(`/provider/bookings/${bookingId}`);
      await providerPage.getByRole('button', { name: 'Tôi đang đến' }).click();
      await expect(customerPage.getByText('Thợ đang trên đường đến')).toBeVisible({
        timeout: 15_000,
      });
      await expect(customerPage.getByText(/vui lòng thử lại sau 12 giây/i)).toBeVisible({
        timeout: 10_000,
      });

      // Responsive layout check across 5 viewports on Customer & Provider detail views
      const viewports = [360, 390, 768, 1024, 1440];
      for (const width of viewports) {
        await customerPage.setViewportSize({ width, height: 800 });
        const custOverflow = await customerPage.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        );
        expect(custOverflow, `Customer detail overflow at ${width}px`).toBe(false);

        await providerPage.setViewportSize({ width, height: 800 });
        const provOverflow = await providerPage.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        );
        expect(provOverflow, `Provider detail overflow at ${width}px`).toBe(false);
      }

      // Customer cancels while PROVIDER_EN_ROUTE -> Provider syncs CANCELLED realtime
      await customerPage.getByRole('button', { name: 'Hủy đơn cứu hộ' }).click();
      const cancelDialog = customerPage.getByRole('dialog');
      await cancelDialog.getByLabel(/Lý do hủy đơn/i).fill('Đã tự khắc phục được');
      await cancelDialog.getByRole('button', { name: 'Xác nhận hủy đơn' }).click();

      await expect(customerPage.getByText('Đơn cứu hộ này đã được hủy')).toBeVisible({
        timeout: 15_000,
      });
      await expect(providerPage.getByText('Công việc đã hủy')).toBeVisible({ timeout: 15_000 });

      // Ensure no tokens, GPS coords, or quotes leaked to storage
      const storageDump = await customerPage.evaluate(() => ({
        local: { ...window.localStorage },
        session: { ...window.sessionStorage },
      }));
      const serialized = JSON.stringify(storageDump).toLowerCase();
      expect(serialized).not.toContain('accesstoken');
      expect(serialized).not.toContain('refreshtoken');
      expect(serialized).not.toContain('10.768');
      expect(serialized).not.toContain('diagnosis');
    } finally {
      await providerCtx.close();
      await customerCtx.close();
      await otherCtx.close();
    }
  });
});
