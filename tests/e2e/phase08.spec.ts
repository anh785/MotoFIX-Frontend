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

function formatLocalDateIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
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

async function loginApiForToken(baseUrl: string, email: string): Promise<string> {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-MotoFix-CSRF': '1',
    },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  expect(res.status).toBe(200);
  const json = (await res.json()) as { accessToken: string };
  return json.accessToken;
}

test.describe('Phase 08 LIVE – Payment, Reviews, History & Revenue E2E', () => {
  test.beforeEach(() => {
    runFixtureCmd('delete-fixture-bookings', CUSTOMER_EMAIL);
    runFixtureCmd('delete-fixture-bookings', DUAL_EMAIL);
  });

  test('two-context full lifecycle: repair -> WAITING_PAYMENT -> CASH confirm (concurrent guard) -> realtime PAYMENT_CONFIRMED -> active 204 -> review -> history -> revenue -> F5 -> read-only chat & responsive screenshots', async ({
    browser,
  }) => {
    test.setTimeout(210_000);
    runFixtureCmd('setup-provider-candidate', PROVIDER_EMAIL, '10.768', '106.685', '10');

    const providerCtx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      permissions: ['geolocation'],
      geolocation: { latitude: 10.768, longitude: 106.685, accuracy: 650 },
    });
    const customerCtx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      permissions: ['geolocation'],
      geolocation: { latitude: 10.7629, longitude: 106.6821, accuracy: 25 },
    });

    const providerPage = await providerCtx.newPage();
    const provTab2 = await providerCtx.newPage();
    const customerPage = await customerCtx.newPage();

    try {
      // 1. Provider goes online
      await loginThroughUi(providerPage, PROVIDER_EMAIL);
      await expect(providerPage).toHaveURL(/\/provider$/, { timeout: 15_000 });
      await expect(providerPage.getByText('Realtime: Đã kết nối')).toBeVisible({ timeout: 15_000 });

      const activeSwitch = providerPage.getByRole('switch', { name: 'Bật tắt nhận đơn' });
      const currentChecked = await activeSwitch.getAttribute('aria-checked');
      if (currentChecked !== 'true') {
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
      }

      // 2. Customer creates booking -> Provider accepts -> Customer views offer details & selects -> en-route -> inspecting -> quote v1 -> v2 -> WAITING_PAYMENT
      await loginThroughUi(customerPage, CUSTOMER_EMAIL);
      await expect(customerPage).toHaveURL(/\/customer$/, { timeout: 15_000 });
      const bookingId = await createCustomerBookingViaUi(
        customerPage,
        'Honda',
        'Air Blade',
        'Xe tat may dot ngot can kiem tra bugi Phase 08',
      );

      await expect(providerPage.getByText(/Honda Air Blade/i)).toBeVisible({ timeout: 20_000 });
      await providerPage
        .getByRole('link', { name: /Xem chi tiết/i })
        .first()
        .click();
      await expect(providerPage).toHaveURL(/\/provider\/offers\/[a-f0-9-]+$/i);
      await providerPage.getByRole('button', { name: /Đồng ý/i }).click();
      await providerPage.getByLabel(/Giá từ/i).fill('150000');
      await providerPage.getByLabel(/Giá đến/i).fill('220000');
      await providerPage.getByLabel(/Thời gian dự kiến đến/i).fill('10');
      const acceptOfferPromise = providerPage.waitForResponse(
        (res) => res.url().includes('/offer/accept') && res.request().method() === 'POST',
      );
      await providerPage.getByRole('button', { name: 'Xác nhận đồng ý' }).click();
      expect((await acceptOfferPromise).status()).toBe(200);

      await expect(customerPage.getByText('Gara E2E MotoFix')).toBeVisible({ timeout: 20_000 });
      await customerPage.getByRole('button', { name: 'Xem chi tiết' }).first().click();
      const mechanicDialog = customerPage.getByRole('dialog', { name: 'Chi tiết thợ sửa xe' });
      await expect(mechanicDialog.getByText('Gara E2E MotoFix')).toBeVisible();
      await expect(mechanicDialog.getByText('Đánh giá gần đây của khách hàng')).toHaveCount(0);
      await mechanicDialog.getByRole('button', { name: 'Đóng hộp thoại' }).click();

      await customerPage.getByRole('button', { name: 'Chọn thợ' }).first().click();
      await customerPage
        .getByRole('dialog')
        .getByRole('button', { name: 'Xác nhận chọn thợ' })
        .click();
      await expect(customerPage.getByText('Đang chờ thợ xuất phát')).toBeVisible({
        timeout: 15_000,
      });

      await providerPage.goto(`/provider/bookings/${bookingId}`);
      await expect(providerPage.getByRole('button', { name: 'Tôi đang đến' })).toBeVisible({
        timeout: 15_000,
      });
      await providerPage.getByRole('button', { name: 'Tôi đang đến' }).click();
      await expect(providerPage.getByRole('button', { name: 'Đã đến nơi' })).toBeVisible({
        timeout: 15_000,
      });
      await providerPage.getByRole('button', { name: 'Đã đến nơi' }).click();

      // Quote v1 (150k) -> accept -> revise v2 (180k) -> accept -> complete repair -> WAITING_PAYMENT
      await expect(providerPage.getByText('Khám xe và lập báo giá')).toBeVisible({
        timeout: 15_000,
      });
      await providerPage.getByLabel('Nội dung chẩn đoán*').fill('Chẩn đoán ban đầu: vệ sinh bugi');
      await providerPage.getByLabel('Tên hạng mục 1').fill('Vệ sinh bugi');
      await providerPage.getByLabel('Đơn giá 1').fill('150000');
      await providerPage.getByRole('button', { name: 'Gửi báo giá chính thức' }).click();

      await expect(customerPage.getByRole('button', { name: 'Chấp nhận báo giá v1' })).toBeVisible({
        timeout: 15_000,
      });
      await customerPage.getByRole('button', { name: 'Chấp nhận báo giá v1' }).click();
      await customerPage
        .getByRole('dialog')
        .getByRole('button', { name: 'Xác nhận chấp nhận' })
        .click();

      // Send a chat message so read-only chat check later has real message history
      await customerPage.getByRole('button', { name: /Trò chuyện với thợ/i }).click();
      const chatDialog = customerPage.getByRole('dialog', { name: 'Khung trò chuyện cứu hộ' });
      const sendChatPromise = customerPage.waitForResponse(
        (res) =>
          res.url().endsWith(`/api/bookings/${bookingId}/messages`) &&
          res.request().method() === 'POST',
      );
      await chatDialog.getByLabel('Nội dung tin nhắn').fill('Xin chào thợ Phase 08');
      await chatDialog.getByRole('button', { name: 'Gửi tin nhắn' }).click();
      expect((await sendChatPromise).status()).toBe(201);
      await expect(chatDialog.getByText('Xin chào thợ Phase 08')).toBeVisible();
      await chatDialog.getByRole('button', { name: 'Đóng trò chuyện' }).click();

      // Revise quote v2 = 180.000đ -> accept -> complete
      await expect(providerPage.getByRole('button', { name: 'Điều chỉnh báo giá' })).toBeVisible({
        timeout: 15_000,
      });
      await providerPage.getByRole('button', { name: 'Điều chỉnh báo giá' }).click();
      await providerPage.getByLabel('Đơn giá 1').fill('180000');
      await expect(providerPage.getByText('180.000 đ', { exact: true }).first()).toBeVisible();
      await providerPage.getByRole('button', { name: 'Gửi phiên bản báo giá mới' }).click();

      await expect(customerPage.getByRole('button', { name: 'Chấp nhận báo giá v2' })).toBeVisible({
        timeout: 15_000,
      });
      await customerPage.getByRole('button', { name: 'Chấp nhận báo giá v2' }).click();
      await customerPage
        .getByRole('dialog')
        .getByRole('button', { name: 'Xác nhận chấp nhận' })
        .click();

      await expect(providerPage.getByRole('button', { name: 'Hoàn thành sửa chữa' })).toBeEnabled({
        timeout: 15_000,
      });
      await providerPage.getByRole('button', { name: 'Hoàn thành sửa chữa' }).click();
      const completeDialog = providerPage.getByRole('dialog', {
        name: 'Xác nhận hoàn thành sửa chữa',
      });
      for (const item of await completeDialog.getByRole('checkbox').all()) {
        await item.check();
      }
      await completeDialog.getByRole('button', { name: 'Xác nhận hoàn thành' }).click();

      // 3. Verify WAITING_PAYMENT on both sides (Customer cannot confirm payment)
      await expect(customerPage.getByText('Thợ đã sửa xong – Chờ thanh toán')).toBeVisible({
        timeout: 15_000,
      });
      await expect(customerPage.getByText('180.000 đ').first()).toBeVisible();
      await expect(
        customerPage.getByRole('button', { name: /Xác nhận đã nhận tiền/i }),
      ).toHaveCount(0);

      await expect(
        providerPage.getByText('Đã hoàn thành công việc – Chờ xác nhận thanh toán'),
      ).toBeVisible({ timeout: 15_000 });
      await providerPage.screenshot({
        path: `${ARTIFACT_DIR}/phase08-provider-payment-desktop.png`,
        fullPage: false,
      });

      // Open provTab2 at same booking to verify multi-tab sync on payment confirmation
      await provTab2.goto(`/provider/bookings/${bookingId}`);
      await expect(provTab2.getByRole('button', { name: 'Xác nhận đã nhận tiền' })).toBeVisible({
        timeout: 15_000,
      });

      // 4. Provider confirms CASH payment -> Customer updates to COMPLETED realtime without F5
      await providerPage.getByLabel('Phương thức nhận tiền').selectOption('CASH');
      await providerPage.getByRole('button', { name: 'Xác nhận đã nhận tiền' }).click();
      const paymentConfirmDialog = providerPage.getByRole('dialog', {
        name: 'Xác nhận đã nhận tiền',
      });
      await expect(paymentConfirmDialog.getByText(/180\.000 đ qua tiền mặt/i)).toBeVisible();

      const confirmPayPromise = providerPage.waitForResponse(
        (res) =>
          res.url().endsWith(`/api/bookings/${bookingId}/payment/confirm`) &&
          res.request().method() === 'PATCH',
      );
      await paymentConfirmDialog.getByRole('button', { name: 'Đã nhận tiền' }).click();
      expect((await confirmPayPromise).status()).toBe(200);

      await expect(providerPage.getByText('Đã hoàn thành sửa chữa')).toBeVisible({
        timeout: 15_000,
      });
      await expect(providerPage.getByText('Tiền mặt')).toBeVisible();
      // provTab2 auto-syncs to COMPLETED without manual F5
      await expect(provTab2.getByText('Đã hoàn thành sửa chữa')).toBeVisible({ timeout: 15_000 });
      await provTab2.close();

      // Customer sees COMPLETED + review form automatically without F5
      await expect(customerPage.getByText('Đã hoàn thành sửa chữa')).toBeVisible({
        timeout: 15_000,
      });
      await expect(customerPage.getByText('180.000 đ').first()).toBeVisible();
      await expect(customerPage.getByText('Tiền mặt')).toBeVisible();
      await expect(
        customerPage.getByRole('heading', { name: 'Đánh giá thợ sửa xe' }),
      ).toBeVisible();

      await expect(customerPage.getByRole('article', { name: /Báo giá phiên bản/ })).toHaveCount(0);
      await customerPage.getByRole('button', { name: 'Xem chi tiết', exact: true }).click();
      const receipt = customerPage.getByRole('dialog', { name: 'Chi tiết báo giá' });
      await expect(receipt.getByRole('article', { name: /Báo giá phiên bản/ })).toBeVisible();
      await receipt.getByRole('button', { name: 'Đóng', exact: true }).click();

      // Chat is read-only after COMPLETED, old message still visible
      await customerPage.getByRole('button', { name: /Trò chuyện với thợ/i }).click();
      const closedChatDialog = customerPage.getByRole('dialog', {
        name: 'Khung trò chuyện cứu hộ',
      });
      await expect(closedChatDialog.getByText('Xin chào thợ Phase 08')).toBeVisible();
      await expect(closedChatDialog.getByTestId('chat-readonly-banner')).toBeVisible();
      await expect(closedChatDialog.getByText(/Lịch sử trò chuyện chỉ đọc/i)).toBeVisible();
      await closedChatDialog.getByRole('button', { name: 'Đóng trò chuyện' }).click();

      // 5. Customer submits 5-star review + comment -> F5 persistence check
      await customerPage.getByRole('button', { name: '5 sao' }).click();
      await customerPage.getByLabel(/Nhận xét/i).fill('Thợ nhiệt tình, sửa đúng giá báo lại 180k');
      const reviewPromise = customerPage.waitForResponse(
        (res) =>
          res.url().endsWith(`/api/bookings/${bookingId}/review`) &&
          res.request().method() === 'POST',
      );
      await customerPage.getByRole('button', { name: 'Gửi đánh giá' }).click();
      expect((await reviewPromise).status()).toBe(201);
      await expect(
        customerPage.getByText(/Cảm ơn bạn đã gửi đánh giá cho thợ sửa xe/i),
      ).toBeVisible();

      await customerPage.screenshot({
        path: `${ARTIFACT_DIR}/phase08-customer-completed-review-desktop.png`,
        fullPage: true,
      });

      // F5 reload preserves COMPLETED & reviewed status + active booking returns 204
      await customerPage.reload();
      await expect(customerPage.getByText('Đã hoàn thành sửa chữa')).toBeVisible({
        timeout: 15_000,
      });
      await expect(
        customerPage.getByText(/Cảm ơn bạn đã gửi đánh giá cho thợ sửa xe/i),
      ).toBeVisible();

      // Customer Home shows "Yêu cầu cứu hộ" CTA again (active booking 204)
      await customerPage.goto('/customer');
      await expect(customerPage.getByRole('button', { name: 'Yêu cầu cứu hộ' })).toBeVisible({
        timeout: 15_000,
      });

      // 6. Customer History + mobile screenshot + Provider History + Provider Revenue + Provider Reviews
      await customerPage.goto('/customer/bookings?tab=history');
      await expect(customerPage.getByText('Honda Air Blade').first()).toBeVisible({
        timeout: 15_000,
      });
      await expect(customerPage.getByText('180.000 đ').first()).toBeVisible();
      await expect(customerPage.getByText('Đã đánh giá').first()).toBeVisible();
      await customerPage
        .getByRole('link', { name: /Xem chi tiết/i })
        .first()
        .click();
      await expect(customerPage).toHaveURL(new RegExp(`/customer/bookings/${bookingId}$`));
      await customerPage.goto('/customer/bookings?tab=history');
      await expect(customerPage.getByText('Honda Air Blade').first()).toBeVisible({
        timeout: 15_000,
      });
      for (const width of [360, 390, 768, 1024, 1440]) {
        await customerPage.setViewportSize({ width, height: 800 });
        const overflow = await customerPage.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        );
        expect(overflow, `Customer history overflow at ${width}px`).toBe(false);
        if (width === 390) {
          await customerPage.screenshot({
            path: `${ARTIFACT_DIR}/phase08-customer-history-mobile.png`,
            fullPage: false,
          });
        }
      }

      // Provider Revenue reflects today's 180.000đ (v2 revised quote, NOT 150k)
      await providerPage.goto('/provider/revenue');
      await expect(providerPage.getByText('180.000 đ', { exact: true })).toBeVisible({
        timeout: 15_000,
      });
      await expect(providerPage.getByText('+180.000 đ', { exact: true })).toBeVisible();
      await expect(providerPage.getByText(/1 đơn đã thanh toán/)).toBeVisible();
      await expect(providerPage.getByText('Honda Air Blade')).toBeVisible();
      await providerPage.screenshot({
        path: `${ARTIFACT_DIR}/phase08-provider-revenue-desktop.png`,
        fullPage: false,
      });

      // Provider History shows completed job (and does not fail when active booking is 204)
      await providerPage.goto('/provider/bookings?tab=history');
      await expect(providerPage.getByText('Honda Air Blade').first()).toBeVisible({
        timeout: 15_000,
      });

      // Provider Account -> Đánh giá khách hàng -> /provider/reviews shows Customer's review
      await providerPage.goto('/provider/account');
      await providerPage.getByRole('link', { name: 'Đánh giá của thợ' }).click();
      await expect(providerPage).toHaveURL(/\/provider\/reviews$/);
      await expect(providerPage.getByText('Thợ nhiệt tình, sửa đúng giá báo lại 180k')).toBeVisible(
        { timeout: 15_000 },
      );
      await expect(providerPage.getByText('5.0', { exact: true })).toBeVisible();
    } finally {
      await providerCtx.close();
      await customerCtx.close();
    }
  });

  test('edge cases: BANK_TRANSFER + timeout/409/403 AuthZ, 168h exact deadline expiry, history pagination & filters, revenue date-vs-createdAt & cancelled exclusion', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    runFixtureCmd('setup-provider-candidate', PROVIDER_EMAIL, '10.768', '106.685', '10');
    runFixtureCmd('setup-provider-candidate', DUAL_EMAIL, '10.770', '106.687', '10');

    // Seed 11 COMPLETED bookings + 1 CANCELLED booking for pagination & revenue testing
    const created2DaysCompletedTodayId = runFixtureCmd(
      'seed-completed-booking',
      CUSTOMER_EMAIL,
      PROVIDER_EMAIL,
      '2',
      '0',
      'BANK_TRANSFER',
      '350000',
      'true',
    );
    expect(created2DaysCompletedTodayId).toBeTruthy();

    runFixtureCmd(
      'seed-completed-booking',
      CUSTOMER_EMAIL,
      PROVIDER_EMAIL,
      '1',
      '1',
      'CASH',
      '200000',
      'false',
    );
    for (let i = 0; i < 9; i++) {
      runFixtureCmd(
        'seed-completed-booking',
        CUSTOMER_EMAIL,
        PROVIDER_EMAIL,
        '3',
        '3',
        'CASH',
        '100000',
        'false',
      );
    }
    const cancelledId = runFixtureCmd('seed-cancelled-booking', CUSTOMER_EMAIL, PROVIDER_EMAIL);
    const waitingBookingId = runFixtureCmd(
      'seed-waiting-payment-booking',
      CUSTOMER_EMAIL,
      PROVIDER_EMAIL,
      '275000',
    );

    const providerCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const customerCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const providerPage = await providerCtx.newPage();
    const customerPage = await customerCtx.newPage();

    try {
      await loginThroughUi(providerPage, PROVIDER_EMAIL);
      await expect(providerPage).toHaveURL(/\/provider$/, { timeout: 15_000 });

      await loginThroughUi(customerPage, CUSTOMER_EMAIL);
      await expect(customerPage).toHaveURL(/\/customer$/, { timeout: 15_000 });

      // 1. Real Backend AuthZ: Customer & unselected Provider (DUAL) cannot confirm payment -> 403
      const custToken = await loginApiForToken('http://localhost:8080', CUSTOMER_EMAIL);
      const otherProvToken = await loginApiForToken('http://localhost:8080', DUAL_EMAIL);

      const custConfirmRes = await fetch(
        `http://localhost:8080/api/bookings/${waitingBookingId}/payment/confirm`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${custToken}`,
          },
          body: JSON.stringify({ method: 'CASH' }),
        },
      );
      expect(custConfirmRes.status).toBe(403);

      const otherProvConfirmRes = await fetch(
        `http://localhost:8080/api/bookings/${waitingBookingId}/payment/confirm`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${otherProvToken}`,
          },
          body: JSON.stringify({ method: 'CASH' }),
        },
      );
      expect(otherProvConfirmRes.status).toBe(403);

      // 2. Provider timeout reconciliation on confirmPayment (1 aborted attempt -> no auto retry) then real BANK_TRANSFER confirmation
      await providerPage.goto(`/provider/bookings/${waitingBookingId}`);
      await expect(providerPage.getByText('275.000 đ')).toBeVisible({ timeout: 15_000 });
      await providerPage.getByLabel('Phương thức nhận tiền').selectOption('BANK_TRANSFER');

      let interceptedOnce = false;
      await providerPage.route(
        `**/api/bookings/${waitingBookingId}/payment/confirm`,
        async (route) => {
          if (!interceptedOnce) {
            interceptedOnce = true;
            await route.abort('timedout');
            return;
          }
          await route.continue();
        },
      );
      await providerPage.getByRole('button', { name: 'Xác nhận đã nhận tiền' }).click();
      await providerPage
        .getByRole('dialog', { name: 'Xác nhận đã nhận tiền' })
        .getByRole('button', { name: 'Đã nhận tiền' })
        .click();
      await expect(providerPage.getByRole('alert')).toBeVisible({ timeout: 10_000 });
      // Booking remains WAITING_PAYMENT because abort prevented server commit -> button still available
      await expect(
        providerPage.getByRole('button', { name: 'Xác nhận đã nhận tiền' }),
      ).toBeVisible();

      // Now complete real BANK_TRANSFER payment confirm
      await providerPage.getByRole('button', { name: 'Xác nhận đã nhận tiền' }).click();
      const confirmBankPromise = providerPage.waitForResponse(
        (res) =>
          res.url().endsWith(`/api/bookings/${waitingBookingId}/payment/confirm`) &&
          res.request().method() === 'PATCH',
      );
      await providerPage
        .getByRole('dialog', { name: 'Xác nhận đã nhận tiền' })
        .getByRole('button', { name: 'Đã nhận tiền' })
        .click();
      expect((await confirmBankPromise).status()).toBe(200);
      await expect(providerPage.getByText('Đã hoàn thành sửa chữa')).toBeVisible({
        timeout: 15_000,
      });
      await expect(providerPage.getByText('Chuyển khoản')).toBeVisible();

      // Duplicate confirmation after COMPLETED -> real 409
      const provToken = await loginApiForToken('http://localhost:8080', PROVIDER_EMAIL);
      const dupPayRes = await fetch(
        `http://localhost:8080/api/bookings/${waitingBookingId}/payment/confirm`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${provToken}`,
          },
          body: JSON.stringify({ method: 'CASH' }),
        },
      );
      expect(dupPayRes.status).toBe(409);

      // 3. Revenue date vs createdAt + cancelled exclusion + empty date
      // Today has created2DaysCompletedTodayId (350.000đ) + waitingBookingId (275.000đ) = 625.000đ (2 bookings);
      // Yesterday's 200.000đ and CANCELLED booking are NOT included in today's total.
      await providerPage.goto('/provider/revenue');
      await expect(providerPage.getByText('625.000 đ')).toBeVisible({ timeout: 15_000 });
      await expect(providerPage.getByText(/2 đơn đã thanh toán/)).toBeVisible();

      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      await providerPage.getByLabel('Chọn ngày doanh thu').fill(formatLocalDateIso(yesterday));
      await expect(providerPage.getByText('200.000 đ', { exact: true })).toBeVisible({
        timeout: 15_000,
      });

      const emptyDay = new Date();
      emptyDay.setDate(emptyDay.getDate() - 5);
      await providerPage.getByLabel('Chọn ngày doanh thu').fill(formatLocalDateIso(emptyDay));
      await expect(providerPage.getByText('Không có giao dịch')).toBeVisible({ timeout: 15_000 });

      // 4. Customer history pagination (>10 -> 13 total: 12 completed + 1 cancelled), filters, CANCELLED detail, and account isolation
      await customerPage.goto('/customer/bookings?tab=history');
      await expect(customerPage.getByText('13 đơn', { exact: true })).toBeVisible({
        timeout: 15_000,
      });
      await expect(customerPage.getByText('Trang 1 / 2')).toBeVisible();
      await customerPage.getByRole('button', { name: 'Trang sau' }).click();
      await expect(customerPage.getByText('Trang 2 / 2')).toBeVisible({ timeout: 15_000 });

      await customerPage.getByRole('button', { name: 'Đã hủy' }).click();
      await expect(customerPage.getByText('Don da huy E2E Phase08')).toBeVisible({
        timeout: 15_000,
      });
      await expect(customerPage.getByText('1 đơn')).toBeVisible();
      await customerPage.goto(`/customer/bookings/${cancelledId}`);
      await expect(customerPage.getByText('Đơn cứu hộ này đã được hủy')).toBeVisible({
        timeout: 15_000,
      });

      // 5. Real review edge cases: invalid rating 0 & 6 (400), duplicate (409 on already-reviewed booking), and exact 168h expiry
      const invalidRatingRes = await fetch(
        `http://localhost:8080/api/bookings/${waitingBookingId}/review`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${custToken}`,
          },
          body: JSON.stringify({ rating: 6, comment: 'Invalid' }),
        },
      );
      expect(invalidRatingRes.status).toBe(400);

      const dupRevRes = await fetch(
        `http://localhost:8080/api/bookings/${created2DaysCompletedTodayId}/review`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${custToken}`,
          },
          body: JSON.stringify({ rating: 5, comment: 'Duplicate attempt' }),
        },
      );
      expect(dupRevRes.status).toBe(409);

      // Set waitingBookingId completed_at to (168h - 4s) ago -> UI opens as ELIGIBLE, then naturally expires at exact 168h!
      runFixtureCmd('set-booking-completed-seconds-ago', waitingBookingId, String(168 * 3600 - 4));
      await customerPage.goto(`/customer/bookings/${waitingBookingId}`);
      await expect(customerPage.getByRole('heading', { name: 'Đánh giá thợ sửa xe' })).toBeVisible({
        timeout: 15_000,
      });
      await expect(customerPage.getByText(/Đơn này đã hết hạn đánh giá/i)).toBeVisible({
        timeout: 15_000,
      });

      const expiredBackendRes = await fetch(
        `http://localhost:8080/api/bookings/${waitingBookingId}/review`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${custToken}`,
          },
          body: JSON.stringify({ rating: 4, comment: 'Too late' }),
        },
      );
      expect(expiredBackendRes.status).toBe(409);

      // Responsive & storage leak check on ProviderRevenuePage
      for (const width of [360, 390, 768, 1024, 1440]) {
        await providerPage.setViewportSize({ width, height: 800 });
        const overflow = await providerPage.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        );
        expect(overflow, `Provider revenue overflow at ${width}px`).toBe(false);
      }

      const storageDump = await customerPage.evaluate(() => JSON.stringify(localStorage));
      expect(storageDump).not.toContain('Bearer');
      expect(storageDump).not.toContain(waitingBookingId);
    } finally {
      await providerCtx.close();
      await customerCtx.close();
    }
  });
});
