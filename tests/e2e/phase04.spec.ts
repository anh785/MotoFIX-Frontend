import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'E2ePhase1@Password!';
const CUSTOMER_EMAIL = 'e2e.customer.phase1@motofix.test';
const PROVIDER_EMAIL = 'e2e.provider.phase1@motofix.test';

const ARTIFACT_DIR =
  'C:/Users/Admin/.gemini/antigravity/brain/dca07db2-2fde-4723-b247-93f1c5d99fcb';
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

async function setupMapboxE2eStubs(page: Page) {
  await page.addInitScript(() => {
    (window as Window & { __MOTOFIX_ENV__?: Record<string, string> }).__MOTOFIX_ENV__ = {
      VITE_MAPBOX_ACCESS_TOKEN: 'pk.e2e_test_public_token_only',
    };
  });

  await page.route('https://api.mapbox.com/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/search/geocode/v6/forward')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          type: 'FeatureCollection',
          features: [
            {
              id: 'mbx-e2e-1',
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [106.6821, 10.7626] },
              properties: {
                mapbox_id: 'mbx-e2e-1',
                name: '227 Nguyễn Văn Cừ',
                place_formatted: 'Phường 4, Quận 5, TP. Hồ Chí Minh',
                full_address: '227 Nguyễn Văn Cừ, Phường 4, Quận 5, TP. Hồ Chí Minh',
              },
            },
            {
              id: 'mbx-e2e-2',
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [106.7009, 10.7769] },
              properties: {
                mapbox_id: 'mbx-e2e-2',
                name: 'Nguyễn Văn Cừ',
                place_formatted: 'Quận 1, TP. Hồ Chí Minh',
                full_address: 'Nguyễn Văn Cừ, Quận 1, TP. Hồ Chí Minh',
              },
            },
          ],
        }),
      });
      return;
    }

    if (url.includes('/search/geocode/v6/reverse')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          type: 'FeatureCollection',
          features: [
            {
              id: 'mbx-e2e-rev',
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [106.6821, 10.7626] },
              properties: {
                mapbox_id: 'mbx-e2e-rev',
                name: '227 Nguyễn Văn Cừ',
                place_formatted: 'Phường 4, Quận 5, TP. Hồ Chí Minh',
                full_address: '227 Nguyễn Văn Cừ, Phường 4, Quận 5, TP. Hồ Chí Minh',
              },
            },
          ],
        }),
      });
      return;
    }

    // Minimal empty vector style so Mapbox GL mounts cleanly without failing WebGL/network in offline CI
    if (url.includes('/styles/v1/')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          version: 8,
          sources: {},
          layers: [
            { id: 'background', type: 'background', paint: { 'background-color': '#eceff1' } },
          ],
        }),
      });
      return;
    }

    await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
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
  await expect(page).toHaveURL(/\/login$/);
}

test.describe('Phase 04 – Customer Rescue Request, Media Upload, Live Searching & Cancel E2E', () => {
  test.beforeEach(() => {
    runFixtureCmd('delete-fixture-bookings', CUSTOMER_EMAIL);
  });

  test('full 2-step create booking with media upload, real WebSocket OFFER_ACCEPTED, F5 restore, multi-tab cancel, and responsive screenshots', async ({
    context,
  }) => {
    test.setTimeout(90_000);
    // Configure provider fixture near 227 Nguyen Van Cu (10.7626, 106.6821) within 3 km
    runFixtureCmd('setup-provider-candidate', PROVIDER_EMAIL, '10.768', '106.685', '10');

    const tab1 = await context.newPage();
    await setupMapboxE2eStubs(tab1);

    await loginThroughUi(tab1, CUSTOMER_EMAIL);
    await expect(tab1).toHaveURL(/\/customer$/);
    await expect(tab1.getByText('Realtime: Đã kết nối')).toBeVisible({ timeout: 10_000 });

    // Save a vehicle first to test saved vehicle selection in Step 2
    await tab1.goto('/customer/vehicles');
    await tab1.getByLabel(/Hãng xe/i).fill('Honda');
    await tab1.getByLabel(/Dòng xe/i).fill('SH Mode');
    await tab1.getByLabel(/Biển số/i).fill('59P1-456.78');
    await tab1.getByRole('button', { name: 'Thêm xe' }).click();
    await expect(tab1.getByText('Honda SH Mode')).toBeVisible();

    // Navigate from Home issue preset ("Xẹp lốp") -> Step 1 Rescue Location
    await tab1.goto('/customer');
    await tab1.getByRole('button', { name: /Xẹp lốp/i }).click();
    await expect(tab1).toHaveURL(/\/customer\/rescue$/);

    const continueBtn = tab1.getByRole('button', { name: /Tiếp tục/i });
    await expect(continueBtn).toBeDisabled();

    // Search address via Mapbox Geocoding & select first result
    await tab1.getByLabel('Địa điểm cứu hộ').fill('227 Nguyễn Văn Cừ');
    const firstOption = tab1.getByRole('option').first();
    await expect(firstOption).toBeVisible();
    await firstOption.click();

    await expect(tab1.getByText('Đã xác nhận vị trí cứu hộ')).toBeVisible();
    await expect(continueBtn).toBeEnabled();

    await tab1.screenshot({
      path: path.join(ARTIFACT_DIR, 'phase04-rescue-location-desktop.png'),
      fullPage: true,
    });

    await continueBtn.click();
    await expect(tab1).toHaveURL(/\/customer\/rescue\/details$/);

    // Preset problem description hydrated from COMMON_ISSUES ("Xẹp lốp")
    const problemTextarea = tab1.getByLabel(/Mô tả sự cố/i);
    await expect(problemTextarea).toHaveValue(/Thủng lốp/i);

    // Selecting saved vehicle auto-fills brand, model and license plate
    await tab1.getByLabel(/Chọn xe đã lưu/i).selectOption({ index: 1 });
    await expect(tab1.getByLabel(/Hãng xe/i)).toHaveValue('Honda');
    await expect(tab1.getByLabel(/Dòng xe/i)).toHaveValue('SH Mode');
    await expect(tab1.getByLabel(/Biển số xe/i)).toHaveValue('59P1-456.78');

    // Invalid file rejected cleanly
    const mediaInput = tab1.locator('#rescue-media-files');
    await mediaInput.setInputFiles({
      name: 'notes.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('not media'),
    });
    await expect(tab1.getByText(/Chỉ hỗ trợ ảnh/i)).toBeVisible();

    // Valid PNG upload -> submitted to real /api/media -> Supabase Storage + real POST /api/bookings
    await mediaInput.setInputFiles({
      name: 'tire-issue.png',
      mimeType: 'image/png',
      buffer: Buffer.from(TINY_PNG_BASE64, 'base64'),
    });
    await expect(tab1.getByText('tire-issue.png')).toBeVisible();

    await tab1.screenshot({
      path: path.join(ARTIFACT_DIR, 'phase04-rescue-details-desktop.png'),
      fullPage: true,
    });

    const mediaPromise = tab1.waitForResponse(
      (res) => res.url().includes('/api/media') && res.request().method() === 'POST',
    );
    const createBookingPromise = tab1.waitForResponse(
      (res) => res.url().endsWith('/api/bookings') && res.request().method() === 'POST',
    );

    await tab1.getByRole('button', { name: 'Gửi yêu cầu cứu hộ' }).click();

    const mediaRes = await mediaPromise;
    expect(mediaRes.status()).toBe(200);
    const uploadedJson = (await mediaRes.json()) as Array<{ url: string; type: string }>;
    console.log('E2E_UPLOADED_MEDIA_URLS=', JSON.stringify(uploadedJson));

    const createRes = await createBookingPromise;
    expect(createRes.status()).toBe(201);
    const createdBooking = (await createRes.json()) as {
      id: string;
      searchRound: number;
      totalProviders: number;
    };
    const bookingId = createdBooking.id;

    await expect(tab1).toHaveURL(new RegExp(`/customer/bookings/${bookingId}$`));
    await expect(tab1.getByText(/Vòng 1\/3/i).first()).toBeVisible();
    await expect(tab1.getByText('Thợ đã được gửi yêu cầu')).toBeVisible();

    // Active booking guard redirects /customer/rescue -> /customer/bookings/{id}
    await tab1.goto('/customer/rescue');
    await expect(tab1).toHaveURL(new RegExp(`/customer/bookings/${bookingId}$`));

    // Provider accepts incoming offer via real Backend -> triggers live STOMP OFFER_ACCEPTED
    runFixtureCmd('provider-accept-offer', PROVIDER_EMAIL, bookingId);

    // Customer UI renders accepted provider details in real time without manual reload
    await expect(tab1.getByText('Đã có thợ phản hồi')).toBeVisible({ timeout: 10_000 });
    await expect(tab1.getByText('Gara E2E MotoFix')).toBeVisible({ timeout: 10_000 });
    await expect(tab1.getByText(/150\.000 đ/)).toBeVisible();
    await expect(tab1.getByText(/Thợ dự kiến: 12 phút/)).toBeVisible();

    await tab1.screenshot({
      path: path.join(ARTIFACT_DIR, 'phase04-searching-offers-desktop.png'),
      fullPage: true,
    });

    // F5 restore keeps booking, vehicle, round, stats and accepted offer intact
    await tab1.reload();
    await expect(tab1).toHaveURL(new RegExp(`/customer/bookings/${bookingId}$`));
    await expect(tab1.getByText('Gara E2E MotoFix')).toBeVisible({ timeout: 20_000 });

    // Responsive check across 360, 390, 768, 1024, 1440 + mobile screenshot
    for (const width of [360, 390, 768, 1024, 1440]) {
      await tab1.setViewportSize({ width, height: 800 });
      const overflow = await tab1.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow, `Overflow on searching page at ${width}px`).toBe(false);
      if (width === 390) {
        await tab1.screenshot({
          path: path.join(ARTIFACT_DIR, 'phase04-searching-offers-mobile.png'),
          fullPage: true,
        });
      }
    }
    await tab1.setViewportSize({ width: 1280, height: 800 });

    // Open second tab and verify multi-tab cancel sync
    const tab2 = await context.newPage();
    await setupMapboxE2eStubs(tab2);
    await tab2.goto(`/customer/bookings/${bookingId}`);
    await expect(tab2.getByText('Gara E2E MotoFix')).toBeVisible({ timeout: 10_000 });

    await tab1.getByRole('button', { name: 'Hủy đơn' }).click();
    const cancelDialog = tab1.getByRole('dialog');
    await expect(cancelDialog).toBeVisible();
    await cancelDialog.getByLabel(/Lý do hủy đơn/i).fill('Đã tự sửa được');
    await cancelDialog.getByRole('button', { name: 'Xác nhận hủy đơn' }).click();

    await expect(tab1).toHaveURL(/\/customer$/, { timeout: 10_000 });
    await expect(tab1.getByRole('button', { name: 'Yêu cầu cứu hộ' })).toBeVisible();

    // Tab 2 receives BOOKING_CANCELLED via WS/BroadcastChannel and shows cancelled state cleanly
    await expect(tab2.getByText('Đơn cứu hộ này đã được hủy')).toBeVisible({ timeout: 10_000 });

    await tab2.close();
    await logoutThroughUi(tab1);
  });

  test('search rounds 3 -> 6 -> 10 km progression, cooldown gate, and max radius limit', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await setupMapboxE2eStubs(page);

    // Move provider far outside 10 km (e.g. Hanoi coords) so booking stays without accepted offers
    runFixtureCmd('setup-provider-candidate', PROVIDER_EMAIL, '21.0285', '105.8542', '5');

    await loginThroughUi(page, CUSTOMER_EMAIL);
    await expect(page).toHaveURL(/\/customer$/);

    await page.getByRole('button', { name: 'Yêu cầu cứu hộ' }).click();
    await page.getByLabel('Địa điểm cứu hộ').fill('227 Nguyễn Văn Cừ');
    await page.getByRole('option').first().click();
    await page.getByRole('button', { name: /Tiếp tục/i }).click();

    await page.getByLabel(/Hãng xe/i).fill('Yamaha');
    await page.getByLabel(/Dòng xe/i).fill('Exciter');
    await page.getByLabel(/Mô tả sự cố/i).fill('Xe chết máy giữa đường');

    const createPromise = page.waitForResponse(
      (res) => res.url().endsWith('/api/bookings') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Gửi yêu cầu cứu hộ' }).click();
    const createRes = await createPromise;
    expect(createRes.status()).toBe(201);
    const { id: bookingId } = (await createRes.json()) as { id: string };

    await expect(page).toHaveURL(new RegExp(`/customer/bookings/${bookingId}$`));
    await expect(page.getByText('Vòng 1/3 (3 km)')).toBeVisible();

    // Cooldown active -> expand button disabled
    const round2Btn = page.getByRole('button', { name: /mở rộng lên 6 km/i });
    await expect(round2Btn).toBeDisabled();

    // Backdate fixture search timestamp by 16 minutes -> F5 confirms Backend sets canSearchAgain=true
    runFixtureCmd('backdate-booking-search', bookingId, '16');
    await page.reload();

    const triggerRound2Btn = page.getByRole('button', { name: 'Mở rộng bán kính lên 6 km' });
    await expect(triggerRound2Btn).toBeEnabled({ timeout: 10_000 });
    await triggerRound2Btn.click();

    await expect(page.getByText('Vòng 2/3 (6 km)')).toBeVisible({ timeout: 10_000 });

    // Round 2 -> Round 3 (10 km)
    runFixtureCmd('backdate-booking-search', bookingId, '16');
    await page.reload();

    const triggerRound3Btn = page.getByRole('button', { name: 'Mở rộng bán kính lên 10 km' });
    await expect(triggerRound3Btn).toBeEnabled({ timeout: 10_000 });
    await triggerRound3Btn.click();

    await expect(page.getByText('Vòng 3/3 (10 km)')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/Đã quét tới bán kính tối đa 10 km/i)).toBeVisible();

    // Cancel from max round notice
    await page.getByRole('button', { name: 'Hủy đơn cứu hộ' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận hủy đơn' }).click();
    await expect(page).toHaveURL(/\/customer$/, { timeout: 10_000 });

    await logoutThroughUi(page);
  });
});
