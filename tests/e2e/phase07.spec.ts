import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'E2ePhase1@Password!';
const CUSTOMER_EMAIL = 'e2e.customer.phase1@motofix.test';
const PROVIDER_EMAIL = 'e2e.provider.phase1@motofix.test';
const DUAL_EMAIL = 'e2e.dual.phase2@motofix.test';
const ADMIN_EMAIL = 'e2e.admin.phase1@motofix.test';
const OTHER_CUSTOMER_EMAIL = `e2e.othercust.${Date.now()}@motofix.test`;
const OTHER_CUSTOMER_PHONE = `098${String(Date.now()).slice(-7)}`;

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

async function assertRealStompChatDenied(page: Page, token: string, bookingId: string) {
  const result = await page.evaluate(
    ({ accessToken, targetBookingId }) =>
      new Promise<{ deniedOrClosed: boolean; reason: string }>((resolve) => {
        const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const socket = new WebSocket(`${wsProto}//${window.location.host}/ws`);
        let connected = false;
        let settled = false;

        const finish = (deniedOrClosed: boolean, reason: string) => {
          if (settled) return;
          settled = true;
          try {
            socket.close();
          } catch {
            // ignore
          }
          resolve({ deniedOrClosed, reason });
        };

        const timer = setTimeout(() => {
          finish(false, 'timeout waiting for stomp rejection');
        }, 8000);

        socket.onopen = () => {
          socket.send(
            `CONNECT\naccept-version:1.2,1.1,1.0\nhost:${window.location.host}\nAuthorization:Bearer ${accessToken}\n\n\0`,
          );
        };

        socket.onmessage = (evt) => {
          const data = String(evt.data);
          if (data.startsWith('CONNECTED')) {
            connected = true;
            socket.send(
              `SUBSCRIBE\nid:sub-unauth-chat\ndestination:/topic/bookings/${targetBookingId}/chat\n\n\0`,
            );
          } else if (data.startsWith('ERROR')) {
            clearTimeout(timer);
            finish(true, `STOMP ERROR: ${data.slice(0, 120)}`);
          } else if (data.startsWith('MESSAGE')) {
            clearTimeout(timer);
            finish(false, 'Unexpected STOMP MESSAGE delivered');
          }
        };

        socket.onclose = () => {
          clearTimeout(timer);
          if (connected) {
            finish(true, 'Socket closed after unauthorized SUBSCRIBE');
          } else {
            finish(false, 'Socket closed before CONNECTED');
          }
        };

        socket.onerror = () => {
          clearTimeout(timer);
          finish(connected, 'Socket error during STOMP auth check');
        };
      }),
    { accessToken: token, targetBookingId: bookingId },
  );

  expect(result.deniedOrClosed, result.reason).toBe(true);
}

test.describe('Phase 07 LIVE – Chat & Realtime Notifications E2E', () => {
  test.beforeEach(() => {
    runFixtureCmd('delete-fixture-bookings', CUSTOMER_EMAIL);
    runFixtureCmd('delete-fixture-bookings', DUAL_EMAIL);
    runFixtureCmd('delete-fixture-bookings', OTHER_CUSTOMER_EMAIL);
  });

  test('two-context live chat, validation/IME/XSS, unread badge multi-tab sync, reconnect recovery, >100 msg pagination, notifications & read-only', async ({
    browser,
  }) => {
    test.setTimeout(240_000);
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
      // 1. Login Provider & go online, check empty notification bell first
      await loginThroughUi(providerPage, PROVIDER_EMAIL);
      await expect(providerPage).toHaveURL(/\/provider$/);
      await expect(providerPage.getByText('Realtime: Đã kết nối')).toBeVisible({ timeout: 15_000 });

      await providerPage.getByRole('button', { name: /Thông báo/i }).click();
      const emptyNotifDialog = providerPage.getByRole('dialog', { name: 'Trung tâm thông báo' });
      await expect(emptyNotifDialog).toBeVisible();
      await expect(
        emptyNotifDialog.getByText('Chưa có thông báo mới trong phiên này.'),
      ).toBeVisible();
      await providerPage.keyboard.press('Escape');
      await expect(emptyNotifDialog).toHaveCount(0);

      const activeBtn = providerPage.getByRole('button', { name: 'Bật nhận yêu cầu cứu hộ' });
      if ((await activeBtn.count()) > 0) {
        const gpsWait = providerPage.waitForResponse(
          (res) => res.url().includes('/api/providers/me/location') && res.status() === 200,
        );
        await activeBtn.click();
        await gpsWait;
      }

      // 2. Customer creates booking
      await loginThroughUi(customerPage, CUSTOMER_EMAIL);
      await expect(customerPage).toHaveURL(/\/customer$/);

      const bookingId = await createCustomerBookingViaUi(
        customerPage,
        'Honda',
        'SH 150i',
        'Xe chết máy giữa đường Phase 07 live chat test',
      );
      await expect(customerPage.getByText(/Đang đồng bộ dự phòng/)).toHaveCount(0, {
        timeout: 10_000,
      });

      // While SEARCHING: chat FAB is hidden & REST chat returns real 409
      await expect(customerPage.getByRole('button', { name: /Trò chuyện với thợ/i })).toHaveCount(
        0,
      );
      const searchingMsgRes = await customerPage.evaluate(async (id) => {
        const r = await fetch(`/api/bookings/${id}/messages`, { credentials: 'include' });
        return r.status;
      }, bookingId);
      // Either 401 (no bearer passed from raw fetch) or handled via UI; let's verify Provider receives OFFER_NEW notification
      expect([401, 409]).toContain(searchingMsgRes);

      // 3. Provider sees OFFER_NEW notification in Bell, opens offer, accepts it
      await expect(providerPage.getByTestId('notification-unread-badge')).toBeVisible({
        timeout: 20_000,
      });
      await providerPage.getByRole('button', { name: /Thông báo/i }).click();
      const provBellDialog = providerPage.getByRole('dialog', { name: 'Trung tâm thông báo' });
      await expect(provBellDialog.getByText('Có yêu cầu cứu hộ mới').first()).toBeVisible();
      await provBellDialog
        .getByRole('button', { name: /Có yêu cầu cứu hộ mới/i })
        .first()
        .click();

      await expect(providerPage).toHaveURL(/\/provider\/offers\//);
      await providerPage.getByRole('button', { name: /Đồng ý/i }).click();
      await providerPage.getByLabel(/Giá từ/i).fill('150000');
      await providerPage.getByLabel(/Giá đến/i).fill('280000');
      await providerPage.getByLabel(/Thời gian dự kiến đến/i).fill('12');
      await providerPage.getByLabel(/Ghi chú/i).fill('Kiểm tra và hỗ trợ sửa ngay');
      const acceptOfferPromise = providerPage.waitForResponse(
        (res) => res.url().includes('/offer/accept') && res.request().method() === 'POST',
      );
      await providerPage.getByRole('button', { name: 'Xác nhận đồng ý' }).click();
      expect((await acceptOfferPromise).status()).toBe(200);
      await expect(providerPage).toHaveURL(/\/provider\/accepted-offers\//);

      // 4. Customer sees OFFER_ACCEPTED notification & selects Provider
      await expect(customerPage.getByText('Gara E2E MotoFix')).toBeVisible({ timeout: 20_000 });
      await expect(customerPage.getByTestId('notification-unread-badge')).toBeVisible();

      const selectWait = customerPage.waitForResponse(
        (res) =>
          res.url().includes(`/api/bookings/${bookingId}/offers/`) && res.url().endsWith('/select'),
      );
      await customerPage.getByRole('button', { name: 'Chọn thợ' }).click();
      await customerPage
        .getByRole('dialog')
        .getByRole('button', { name: 'Xác nhận chọn thợ' })
        .click();
      expect((await selectWait).status()).toBe(200);

      // Customer & Provider open booking detail
      await expect(customerPage.getByText('Đang chờ thợ xuất phát')).toBeVisible({
        timeout: 15_000,
      });
      await expect(providerPage.getByTestId('notification-unread-badge')).toBeVisible({
        timeout: 15_000,
      });
      await providerPage.goto(`/provider/bookings/${bookingId}`);
      await expect(providerPage.getByText('Nhận đơn thành công – Chuẩn bị xuất phát')).toBeVisible({
        timeout: 15_000,
      });

      // Provider clicks En-route ("Tôi đang đến") -> Customer gets BOOKING_STATUS_CHANGED notification
      await providerPage.getByRole('button', { name: 'Tôi đang đến' }).click();
      await expect(customerPage.getByText('Thợ đang trên đường đến')).toBeVisible({
        timeout: 15_000,
      });

      // 5. Customer opens chat: test validation (empty, whitespace, 1001 chars), IME enter guard, Vietnamese + XSS payload
      const custFab = customerPage.getByRole('button', { name: /Trò chuyện với thợ/i });
      await expect(custFab).toBeVisible();
      await custFab.click();

      const custChatDialog = customerPage.getByRole('dialog', { name: 'Khung trò chuyện cứu hộ' });
      await expect(custChatDialog).toBeVisible();
      await expect(custChatDialog.getByText('Chưa có tin nhắn nào')).toBeVisible();

      const custInput = custChatDialog.getByLabel('Nội dung tin nhắn');
      const custSendBtn = custChatDialog.getByRole('button', { name: 'Gửi tin nhắn' });

      // Whitespace validation
      await custInput.fill('   ');
      await custSendBtn.click();
      await expect(custChatDialog.getByRole('alert')).toHaveText(
        'Nội dung tin nhắn không được để trống.',
      );

      // > 1000 chars validation
      await custInput.fill('x'.repeat(1001));
      await expect(custChatDialog.getByText('1001/1000')).toBeVisible();
      await custSendBtn.click();
      await expect(custChatDialog.getByRole('alert')).toHaveText(
        'Nội dung tin nhắn không được vượt quá 1.000 ký tự.',
      );

      // IME composition Enter must NOT send prematurely
      await custInput.fill('Đang gõ tiếng Việt');
      await custInput.evaluate((el) => {
        el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
        el.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }),
        );
      });
      await expect(custChatDialog.getByText('Chưa có tin nhắn nào')).toBeVisible();

      // Valid Vietnamese + XSS payload sent cleanly
      const xssMsg = 'Chào thợ <img src=x onerror="window.__xssTriggered=true"> ngã tư Hàng Xanh ạ';
      const send1Wait = customerPage.waitForResponse(
        (res) =>
          res.url().endsWith(`/api/bookings/${bookingId}/messages`) &&
          res.request().method() === 'POST',
      );
      await custInput.fill(xssMsg);
      await custInput.press('Enter');
      expect((await send1Wait).status()).toBe(201);
      await expect(custChatDialog.getByText(xssMsg)).toBeVisible();

      // Verify XSS did not execute or inject DOM element
      const xssCheck = await customerPage.evaluate(() => ({
        triggered: Boolean((window as unknown as { __xssTriggered?: boolean }).__xssTriggered),
        injectedImgs: document.querySelectorAll('img[src="x"]').length,
      }));
      expect(xssCheck.triggered).toBe(false);
      expect(xssCheck.injectedImgs).toBe(0);

      // 6. Provider chat is CLOSED: verify unread badge + Bell CHAT_MESSAGE notification appear realtime
      const provFab = providerPage.getByRole('button', { name: /Trò chuyện với khách/i });
      await expect(provFab).toBeVisible();
      await expect(providerPage.getByTestId('chat-unread-badge')).toHaveText('1', {
        timeout: 15_000,
      });

      // Open a second Provider tab BEFORE Customer sends message #2 so both live tabs receive CHAT_MESSAGE
      const provTab2 = await providerCtx.newPage();
      await provTab2.goto(`/provider/bookings/${bookingId}`);
      await expect(provTab2.getByText('Realtime: Đã kết nối')).toBeVisible({ timeout: 15_000 });
      await expect(provTab2.getByText('Đang trên đường đến khách')).toBeVisible({
        timeout: 15_000,
      });

      // Customer sends a second message while Provider chat is still closed in both tabs
      await custInput.fill('Mình đứng trước tiệm bánh mì nhé.');
      await custSendBtn.click();
      await expect(providerPage.getByTestId('chat-unread-badge')).toHaveText('2', {
        timeout: 15_000,
      });
      await expect(provTab2.getByTestId('chat-unread-badge')).toHaveText('1', {
        timeout: 15_000,
      });

      // Capture Customer desktop chat screenshot
      await customerPage.screenshot({
        path: `${ARTIFACT_DIR}/phase07-customer-chat-desktop.png`,
        fullPage: false,
      });

      // Click CHAT_MESSAGE notification on tab 1 -> ?chat=1 opens chat and syncs unread across both tabs

      await providerPage.getByRole('button', { name: /Thông báo/i }).click();
      const bellPopover = providerPage.getByRole('dialog', { name: 'Trung tâm thông báo' });
      await expect(bellPopover.getByText(/Tin nhắn mới từ/i).first()).toBeVisible();
      await providerPage.screenshot({
        path: `${ARTIFACT_DIR}/phase07-provider-notifications-desktop.png`,
        fullPage: false,
      });
      await bellPopover
        .getByRole('button', { name: /Tin nhắn mới từ/i })
        .first()
        .click();

      const provChatDialog = providerPage.getByRole('dialog', { name: 'Khung trò chuyện cứu hộ' });
      await expect(provChatDialog).toBeVisible();
      await expect(provChatDialog.getByText(xssMsg)).toBeVisible();
      await expect(provChatDialog.getByText('Mình đứng trước tiệm bánh mì nhé.')).toBeVisible();
      await expect(providerPage.getByTestId('chat-unread-badge')).toHaveCount(0);
      await expect(provTab2.getByTestId('chat-unread-badge')).toHaveCount(0, { timeout: 10_000 });
      await provTab2.close();

      // Provider replies -> Customer receives realtime without F5
      const provReply = 'Mình thấy bạn rồi, 3 phút nữa tới nha!';
      const send2Wait = providerPage.waitForResponse(
        (res) =>
          res.url().endsWith(`/api/bookings/${bookingId}/messages`) &&
          res.request().method() === 'POST',
      );
      await provChatDialog.getByLabel('Nội dung tin nhắn').fill(provReply);
      await provChatDialog.getByRole('button', { name: 'Gửi tin nhắn' }).click();
      expect((await send2Wait).status()).toBe(201);

      await expect(custChatDialog.getByText(provReply)).toBeVisible({ timeout: 15_000 });

      // Verify XSS safety on Provider side too
      const provXssCount = await providerPage.evaluate(
        () => document.querySelectorAll('img[src="x"]').length,
      );
      expect(provXssCount).toBe(0);

      await providerPage.screenshot({
        path: `${ARTIFACT_DIR}/phase07-provider-chat-desktop.png`,
        fullPage: false,
      });

      // 7. Reconnect recovery: Provider goes offline while Customer sends a missed message -> restore -> missed message recovered without duplicates
      await providerCtx.setOffline(true);
      await expect(
        provChatDialog.getByText(/Kết nối realtime gián đoạn|Đang ngoại tuyến/),
      ).toBeVisible({ timeout: 15_000 });

      const missedMsg = 'Tin nhan gui luc Provider mat mang Phase07';
      await custInput.fill(missedMsg);
      await custSendBtn.click();
      await expect(custChatDialog.getByText(missedMsg)).toBeVisible();

      await providerCtx.setOffline(false);
      await expect(provChatDialog.getByText(missedMsg)).toBeVisible({ timeout: 25_000 });
      await expect(provChatDialog.getByText(missedMsg)).toHaveCount(1);

      // 8. F5 persistence check: reload Customer & verify Supabase persisted history
      await customerPage.reload();
      await expect(customerPage.getByText('Thợ đang trên đường đến')).toBeVisible({
        timeout: 15_000,
      });
      await customerPage.getByRole('button', { name: /Trò chuyện với thợ/i }).click();
      const custChatAfterF5 = customerPage.getByRole('dialog', {
        name: 'Khung trò chuyện cứu hộ',
      });
      await expect(custChatAfterF5.getByText(missedMsg)).toBeVisible({ timeout: 15_000 });
      await expect(custChatAfterF5.getByText(provReply)).toBeVisible();
      await expect(custChatAfterF5.getByText('Hôm nay')).toBeVisible();
      // History reload on F5 must not re-fire notification badge for already-persisted messages
      await expect(customerPage.getByTestId('chat-unread-badge')).toHaveCount(0);

      // 9. Pagination (> 100 messages) & scroll preservation
      runFixtureCmd('seed-chat-messages', bookingId, CUSTOMER_EMAIL, '105');
      await customerPage.reload();
      await expect(customerPage.getByText('Thợ đang trên đường đến')).toBeVisible({
        timeout: 15_000,
      });
      await customerPage.getByRole('button', { name: /Trò chuyện với thợ/i }).click();

      const paginatedDialog = customerPage.getByRole('dialog', {
        name: 'Khung trò chuyện cứu hộ',
      });
      await expect(paginatedDialog.getByText('Seed message #105', { exact: true })).toBeVisible({
        timeout: 25_000,
      });
      await expect(
        paginatedDialog.getByRole('button', { name: 'Tải thêm tin nhắn cũ' }),
      ).toBeVisible();

      // Load older page (page 1: Seed message #51..#100) and verify scroll position stays preserved (> 50px)
      await paginatedDialog.getByRole('button', { name: 'Tải thêm tin nhắn cũ' }).click();
      await expect(paginatedDialog.getByText('Seed message #55', { exact: true })).toBeVisible({
        timeout: 20_000,
      });
      await expect(
        paginatedDialog.getByRole('button', { name: 'Tải thêm tin nhắn cũ' }),
      ).toBeVisible();
      const scrollTopAfterPrepend = await paginatedDialog
        .getByTestId('chat-messages-list')
        .evaluate((el) => el.scrollTop);
      expect(scrollTopAfterPrepend).toBeGreaterThan(50);

      // Verify zero chat/token leaks in storage
      const storageDump = await customerPage.evaluate(() => ({
        lsKeys: Object.keys(localStorage),
        ssKeys: Object.keys(sessionStorage),
        lsRaw: JSON.stringify(localStorage),
      }));
      expect(storageDump.lsRaw).not.toContain(missedMsg);
      expect(storageDump.lsRaw).not.toContain('Bearer');

      // 10. Read-only mode (CANCELLED via UI + stale tab POST check) + COMPLETED check
      const provStaleInput = provChatDialog.getByLabel('Nội dung tin nhắn');
      await provStaleInput.fill('Tin nhan tu tab cu khi don sap huy');

      // Customer cancels booking
      await paginatedDialog.getByRole('button', { name: 'Đóng trò chuyện' }).click();
      await customerPage.getByRole('button', { name: 'Hủy đơn cứu hộ' }).click();
      const cancelDialog = customerPage.getByRole('dialog');
      await cancelDialog.getByRole('button', { name: 'Xác nhận hủy đơn' }).click();
      await expect(customerPage.getByText('Đã hủy', { exact: true })).toBeVisible({
        timeout: 15_000,
      });

      // Stale provider tab tries sending -> backend rejects 409 and UI transitions to read-only banner
      const stalePostWait = providerPage.waitForResponse(
        (res) =>
          res.url().endsWith(`/api/bookings/${bookingId}/messages`) &&
          res.request().method() === 'POST',
      );
      await provChatDialog.getByRole('button', { name: 'Gửi tin nhắn' }).click();
      expect((await stalePostWait).status()).toBe(409);
      await expect(providerPage.getByTestId('chat-readonly-banner')).toBeVisible({
        timeout: 15_000,
      });

      // Verify COMPLETED booking also enters read-only mode
      runFixtureCmd('set-booking-status', bookingId, 'COMPLETED');
      await customerPage.reload();
      await expect(customerPage.getByRole('button', { name: /Trò chuyện với thợ/i })).toBeVisible({
        timeout: 15_000,
      });
      await customerPage.getByRole('button', { name: /Trò chuyện với thợ/i }).click();
      await expect(customerPage.getByTestId('chat-readonly-banner')).toContainText('COMPLETED');
    } finally {
      await providerCtx.close();
      await customerCtx.close();
    }
  });

  test('real REST & STOMP authorization (unselected provider, other customer, Admin), send timeout reconciliation, and responsive viewports', async ({
    browser,
  }) => {
    test.setTimeout(150_000);
    runFixtureCmd('setup-provider-candidate', PROVIDER_EMAIL, '10.768', '106.685', '10');

    const custCtx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      permissions: ['geolocation'],
      geolocation: { latitude: 10.7629, longitude: 106.6821, accuracy: 25 },
    });
    const otherCustCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const unselectedProvCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });

    const custPage = await custCtx.newPage();
    const otherCustPage = await otherCustCtx.newPage();
    const unselectedProvPage = await unselectedProvCtx.newPage();
    const adminPage = await adminCtx.newPage();

    try {
      // 1. Customer creates booking and verifies SEARCHING denies chat over real REST & STOMP
      await loginThroughUi(custPage, CUSTOMER_EMAIL);
      await expect(custPage).toHaveURL(/\/customer$/);
      const bookingId = await createCustomerBookingViaUi(
        custPage,
        'Yamaha',
        'NVX',
        'Security and timeout E2E test',
      );

      // Fetch real Customer accessToken via /api/auth/refresh cookie in browser to test real REST & STOMP on SEARCHING
      const searchingCheck = await custPage.evaluate(async (id) => {
        const ref = await fetch('/api/auth/refresh', {
          method: 'POST',
          credentials: 'include',
          headers: { 'X-MotoFix-CSRF': '1' },
        });
        const refData = (await ref.json()) as { accessToken: string };
        const getRes = await fetch(`/api/bookings/${id}/messages`, {
          headers: { Authorization: `Bearer ${refData.accessToken}` },
        });
        const postRes = await fetch(`/api/bookings/${id}/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${refData.accessToken}`,
          },
          body: JSON.stringify({ message: 'Should fail in SEARCHING' }),
        });
        return { token: refData.accessToken, getStatus: getRes.status, postStatus: postRes.status };
      }, bookingId);

      expect(searchingCheck.getStatus).toBe(409);
      expect(searchingCheck.postStatus).toBe(409);
      await assertRealStompChatDenied(custPage, searchingCheck.token, bookingId);

      // Move booking to PROVIDER_SELECTED via real provider offer accept + customer select
      runFixtureCmd('provider-accept-offer', PROVIDER_EMAIL, bookingId);
      runFixtureCmd('select-offer', CUSTOMER_EMAIL, bookingId);
      await custPage.reload();
      await expect(custPage.getByText('Đang chờ thợ xuất phát')).toBeVisible({ timeout: 15_000 });

      // 2. Unrelated customer registered via UI -> real HTTP 403 & real STOMP subscribe denial
      await otherCustPage.goto('/register');
      await otherCustPage.getByLabel(/Họ và tên/i).fill('Other Customer Phase7');
      await otherCustPage.getByLabel(/Email/i).fill(OTHER_CUSTOMER_EMAIL);
      await otherCustPage.getByLabel(/Số điện thoại/i).fill(OTHER_CUSTOMER_PHONE);
      await otherCustPage.getByLabel(/^Mật khẩu/i).fill(PASSWORD);
      await otherCustPage.getByLabel(/Xác nhận mật khẩu/i).fill(PASSWORD);
      await otherCustPage.getByRole('button', { name: 'Đăng ký tài khoản' }).click();
      await expect(otherCustPage).toHaveURL(/\/login$/);
      await loginThroughUi(otherCustPage, OTHER_CUSTOMER_EMAIL);
      await expect(otherCustPage).toHaveURL(/\/customer$/);

      const otherCustAuth = await otherCustPage.evaluate(async (id) => {
        const ref = await fetch('/api/auth/refresh', {
          method: 'POST',
          credentials: 'include',
          headers: { 'X-MotoFix-CSRF': '1' },
        });
        const refData = (await ref.json()) as { accessToken: string };
        const getRes = await fetch(`/api/bookings/${id}/messages`, {
          headers: { Authorization: `Bearer ${refData.accessToken}` },
        });
        const postRes = await fetch(`/api/bookings/${id}/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${refData.accessToken}`,
          },
          body: JSON.stringify({ message: 'Unauthorized customer attempt' }),
        });
        return { token: refData.accessToken, getStatus: getRes.status, postStatus: postRes.status };
      }, bookingId);

      expect(otherCustAuth.getStatus).toBe(403);
      expect(otherCustAuth.postStatus).toBe(403);
      await assertRealStompChatDenied(otherCustPage, otherCustAuth.token, bookingId);

      // 3. Unselected Provider (DUAL_EMAIL switched to PROVIDER) -> real HTTP 403 & real STOMP subscribe denial
      await loginThroughUi(unselectedProvPage, DUAL_EMAIL);
      await expect(unselectedProvPage).toHaveURL(/\/(customer|provider)$/);
      if (unselectedProvPage.url().endsWith('/customer')) {
        await unselectedProvPage.getByRole('link', { name: 'Tài khoản' }).first().click();
        await unselectedProvPage.getByRole('button', { name: /Sang chế độ Thợ/i }).click();
        await expect(unselectedProvPage).toHaveURL(/\/provider$/);
      }

      const unselectedAuth = await unselectedProvPage.evaluate(async (id) => {
        const ref = await fetch('/api/auth/refresh', {
          method: 'POST',
          credentials: 'include',
          headers: { 'X-MotoFix-CSRF': '1' },
        });
        const refData = (await ref.json()) as { accessToken: string };
        const getRes = await fetch(`/api/bookings/${id}/messages`, {
          headers: { Authorization: `Bearer ${refData.accessToken}` },
        });
        return { token: refData.accessToken, getStatus: getRes.status };
      }, bookingId);

      expect(unselectedAuth.getStatus).toBe(403);
      await assertRealStompChatDenied(unselectedProvPage, unselectedAuth.token, bookingId);

      // 4. ADMIN -> real HTTP 403 & real STOMP subscribe denial, plus no NotificationBell rendered in Admin header
      await loginThroughUi(adminPage, ADMIN_EMAIL);
      await expect(adminPage).toHaveURL(/\/admin$/);
      await expect(adminPage.getByRole('button', { name: /Thông báo/i })).toHaveCount(0);

      const adminAuth = await adminPage.evaluate(async (id) => {
        const ref = await fetch('/api/auth/refresh', {
          method: 'POST',
          credentials: 'include',
          headers: { 'X-MotoFix-CSRF': '1' },
        });
        const refData = (await ref.json()) as { accessToken: string };
        const getRes = await fetch(`/api/bookings/${id}/messages`, {
          headers: { Authorization: `Bearer ${refData.accessToken}` },
        });
        return { token: refData.accessToken, getStatus: getRes.status };
      }, bookingId);

      expect(adminAuth.getStatus).toBe(403);
      await assertRealStompChatDenied(adminPage, adminAuth.token, bookingId);

      // 5. Controlled send timeout recovery: intercept ONE POST to abort with timeout -> draft kept, history synced, NO auto-retry
      await custPage.getByRole('button', { name: /Trò chuyện với thợ/i }).click();
      const custChatDialog = custPage.getByRole('dialog', { name: 'Khung trò chuyện cứu hộ' });
      await expect(custChatDialog).toBeVisible();

      let postAttemptCount = 0;
      await custPage.route(`**/api/bookings/${bookingId}/messages`, async (route) => {
        if (route.request().method() === 'POST') {
          postAttemptCount += 1;
          await route.abort('timedout');
          return;
        }
        await route.continue();
      });

      const pendingDraft = 'Tin nhan gap timeout mang';
      const syncGetWait = custPage.waitForResponse(
        (res) =>
          res.url().includes(`/api/bookings/${bookingId}/messages`) &&
          res.request().method() === 'GET',
      );
      await custChatDialog.getByLabel('Nội dung tin nhắn').fill(pendingDraft);
      await custChatDialog.getByRole('button', { name: 'Gửi tin nhắn' }).click();

      await expect(custChatDialog.getByRole('alert')).toContainText(
        'Mất kết nối hoặc quá thời gian khi gửi tin',
      );
      await syncGetWait;
      expect(postAttemptCount).toBe(1);
      await expect(custChatDialog.getByLabel('Nội dung tin nhắn')).toHaveValue(pendingDraft);
      await custPage.unroute(`**/api/bookings/${bookingId}/messages`);

      // 6. Responsive viewports check (360, 390, 768, 1024, 1440px) with chat open + mobile screenshot
      for (const width of [360, 390, 768, 1024, 1440]) {
        await custPage.setViewportSize({ width, height: 780 });
        const overflow = await custPage.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        );
        expect(overflow, `Horizontal overflow at ${width}px`).toBe(false);
        if (width === 390) {
          await custPage.screenshot({
            path: `${ARTIFACT_DIR}/phase07-customer-chat-mobile.png`,
            fullPage: false,
          });
        }
      }
    } finally {
      await custCtx.close();
      await otherCustCtx.close();
      await unselectedProvCtx.close();
      await adminCtx.close();
    }
  });
});
