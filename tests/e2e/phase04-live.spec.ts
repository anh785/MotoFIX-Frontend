import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page, type WebSocketRoute } from '@playwright/test';

const PASSWORD = 'E2ePhase1@Password!';
const CUSTOMER_EMAIL = 'e2e.customer.phase1@motofix.test';
const PROVIDER_EMAIL = 'e2e.provider.phase1@motofix.test';

const ARTIFACT_DIR =
  'C:/Users/Admin/.gemini/antigravity/brain/dca07db2-2fde-4723-b247-93f1c5d99fcb';
const FIXTURE_TOOL_PATH = path.resolve(process.cwd(), 'tests/tools/FixtureTool.java');
const MEDIA_LOG_PATH = `${ARTIFACT_DIR}/scratch/e2e-uploaded-media.json`;
const PG_JAR_PATH =
  'C:\\Users\\Admin\\.m2\\repository\\org\\postgresql\\postgresql\\42.7.13\\postgresql-42.7.13.jar';

const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

// Minimal valid ISO Base Media File Format (.mp4: ftyp + mdat)
const TINY_MP4_BUFFER = Buffer.concat([
  Buffer.from([
    0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0x00, 0x00, 0x02, 0x00,
    0x69, 0x73, 0x6f, 0x6d, 0x69, 0x73, 0x6f, 0x32,
  ]),
  Buffer.from([
    0x00, 0x00, 0x00, 0x10, 0x6d, 0x64, 0x61, 0x74, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  ]),
]);

function runFixtureCmd(...args: string[]): string {
  return execFileSync(
    'java',
    ['-Djava.net.preferIPv4Stack=true', '-cp', PG_JAR_PATH, FIXTURE_TOOL_PATH, ...args],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  ).trim();
}

function recordUploadedMedia(items: Array<{ url: string; type: string }>) {
  let existing: Array<{ bucket: string; objectPath: string; url: string; type: string }> = [];
  if (fs.existsSync(MEDIA_LOG_PATH)) {
    try {
      existing = JSON.parse(fs.readFileSync(MEDIA_LOG_PATH, 'utf8'));
    } catch {
      existing = [];
    }
  }
  for (const item of items) {
    const marker = '/storage/v1/object/public/';
    const idx = item.url.indexOf(marker);
    if (idx !== -1) {
      const rel = item.url.slice(idx + marker.length);
      const slash = rel.indexOf('/');
      if (slash !== -1) {
        const bucket = rel.slice(0, slash);
        const objectPath = rel.slice(slash + 1);
        if (!existing.some((e) => e.bucket === bucket && e.objectPath === objectPath)) {
          existing.push({ bucket, objectPath, url: item.url, type: item.type });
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

test.describe('Phase 04 LIVE – Real Mapbox, Video Upload Retry, WS Reconnect & Concurrency', () => {
  test.beforeEach(() => {
    runFixtureCmd('delete-fixture-bookings', CUSTOMER_EMAIL);
  });

  test('live Mapbox map, GPS reverse geocode, forward search, canvas click/drag, radius circle & screenshots (NO Mapbox mocks)', async ({
    context,
  }) => {
    test.setTimeout(90_000);
    runFixtureCmd('setup-provider-candidate', PROVIDER_EMAIL, '10.768', '106.685', '10');

    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 10.7629, longitude: 106.6821 });

    const page = await context.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });

    await loginThroughUi(page, CUSTOMER_EMAIL);
    await expect(page).toHaveURL(/\/customer$/);

    await page.getByRole('button', { name: 'Yêu cầu cứu hộ' }).click();
    await expect(page).toHaveURL(/\/customer\/rescue$/);

    // 1. Verify real Mapbox GL canvas renders without unavailable fallback
    const canvas = page.locator('.mapboxgl-canvas');
    await expect(canvas).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Bản đồ Mapbox chưa khả dụng')).toHaveCount(0);
    const box = await canvas.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThan(200);
    expect(box?.height ?? 0).toBeGreaterThan(200);

    // 2. Real GPS -> real Mapbox Reverse Geocoding v6
    const gpsReversePromise = page.waitForResponse(
      (res) =>
        res.url().includes('api.mapbox.com/search/geocode/v6/reverse') && res.status() === 200,
    );
    await page.getByRole('button', { name: 'Vị trí hiện tại', exact: true }).click();
    const gpsRevRes = await gpsReversePromise;
    expect(gpsRevRes.url()).toContain('permanent=false');

    await expect(page.getByText('Đã xác nhận vị trí cứu hộ')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/Nguyễn Văn Cừ|Hồ Chí Minh/i).first()).toBeVisible();

    // 3. Real Mapbox Forward Geocoding search
    const forwardPromise = page.waitForResponse(
      (res) =>
        res.url().includes('api.mapbox.com/search/geocode/v6/forward') && res.status() === 200,
    );
    await page.getByLabel('Địa điểm cứu hộ').fill('227 Nguyễn Văn Cừ, Hồ Chí Minh');
    await forwardPromise;

    const firstOpt = page.getByRole('option').first();
    await expect(firstOpt).toBeVisible({ timeout: 15_000 });
    await firstOpt.click();
    await expect(page.getByText('Đã xác nhận vị trí cứu hộ')).toBeVisible();
    await page.waitForTimeout(700);

    // 4. Click map canvas & drag marker -> real reverse geocoding resolves new coordinates
    const clickRevPromise = page.waitForResponse(
      (res) =>
        res.url().includes('api.mapbox.com/search/geocode/v6/reverse') && res.status() === 200,
    );
    await page.mouse.click(box!.x + box!.width * 0.65, box!.y + box!.height * 0.4);
    await clickRevPromise;
    await expect(page.getByText('Đã xác nhận vị trí cứu hộ')).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(700);

    const markerEl = page.locator('.mapboxgl-marker').first();
    await expect(markerEl).toBeVisible({ timeout: 10_000 });
    const mBox = await markerEl.boundingBox();
    expect(mBox).not.toBeNull();

    const dragRevPromise = page.waitForResponse(
      (res) =>
        res.url().includes('api.mapbox.com/search/geocode/v6/reverse') && res.status() === 200,
    );
    const startX = mBox!.x + mBox!.width / 2;
    const startY = mBox!.y + mBox!.height / 2;
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + 45, startY + 25, { steps: 8 });
    await page.mouse.up();
    await dragRevPromise;
    await expect(page.getByText('Đã xác nhận vị trí cứu hộ')).toBeVisible({ timeout: 15_000 });

    await page.waitForTimeout(800);
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'phase04-live-map-location-desktop.png'),
      fullPage: true,
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(600);
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'phase04-live-map-location-mobile.png'),
      fullPage: true,
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(300);

    // 5. Create booking -> verify real Mapbox searching map, totalProviders label, & radius circle 3->6 km
    await page.getByRole('button', { name: /Tiếp tục/i }).click();
    await expect(page).toHaveURL(/\/customer\/rescue\/details$/);

    await page.getByLabel(/Hãng xe/i).fill('Honda');
    await page.getByLabel(/Dòng xe/i).fill('Air Blade');
    await page.getByLabel(/Mô tả sự cố/i).fill('Xe bị thủng lốp sau');

    const createPromise = page.waitForResponse(
      (res) => res.url().endsWith('/api/bookings') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Gửi yêu cầu cứu hộ' }).click();
    const createRes = await createPromise;
    expect(createRes.status()).toBe(201);
    const created = (await createRes.json()) as { id: string };

    await expect(page).toHaveURL(new RegExp(`/customer/bookings/${created.id}$`));
    await expect(page.locator('.mapboxgl-canvas')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Thợ đã được gửi yêu cầu')).toBeVisible();
    await expect(page.getByText('Vòng 1/3 (3 km)')).toBeVisible();

    await page.waitForTimeout(1500);
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'phase04-live-searching-desktop.png'),
      fullPage: true,
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(400);
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'phase04-live-searching-mobile.png'),
      fullPage: true,
    });
    await page.setViewportSize({ width: 1440, height: 900 });

    runFixtureCmd('backdate-booking-search', created.id, '16');
    await page.reload();
    const expandBtn = page.getByRole('button', { name: 'Mở rộng bán kính lên 6 km' });
    await expect(expandBtn).toBeEnabled({ timeout: 10_000 });
    await expandBtn.click();
    await expect(page.getByText('Vòng 2/3 (6 km)')).toBeVisible({ timeout: 10_000 });
  });

  test('real .mp4 video upload & failed upload retry preserves form and already-uploaded image', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    runFixtureCmd('setup-provider-candidate', PROVIDER_EMAIL, '10.768', '106.685', '10');

    await loginThroughUi(page, CUSTOMER_EMAIL);
    await expect(page).toHaveURL(/\/customer$/);

    await page.getByRole('button', { name: 'Yêu cầu cứu hộ' }).click();
    const forwardPromise = page.waitForResponse(
      (res) =>
        res.url().includes('api.mapbox.com/search/geocode/v6/forward') && res.status() === 200,
    );
    await page.getByLabel('Địa điểm cứu hộ').fill('227 Nguyễn Văn Cừ, Hồ Chí Minh');
    await forwardPromise;
    await page.getByRole('option').first().click();
    await page.getByRole('button', { name: /Tiếp tục/i }).click();
    await expect(page).toHaveURL(/\/customer\/rescue\/details$/);

    await page.getByLabel(/Hãng xe/i).fill('Honda');
    await page.getByLabel(/Dòng xe/i).fill('Wave Alpha');
    await page.getByLabel(/Biển số xe/i).fill('59A1-111.22');
    await page.getByLabel(/Mô tả sự cố/i).fill('Chết máy sau khi lội nước');

    const mediaInput = page.locator('#rescue-media-files');
    await mediaInput.setInputFiles({
      name: 'issue-photo.png',
      mimeType: 'image/png',
      buffer: Buffer.from(TINY_PNG_BASE64, 'base64'),
    });

    // Fail the first booking POST so image uploads cleanly to Supabase Storage and stays 'Đã tải lên'
    await page.route('**/api/bookings', async (route) => {
      if (route.request().method() === 'POST') {
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Transient booking error' }),
        });
        return;
      }
      await route.continue();
    });

    const firstMediaResPromise = page.waitForResponse(
      (res) => res.url().includes('/api/media') && res.request().method() === 'POST',
    );
    const failedCreatePromise = page.waitForResponse(
      (res) =>
        res.url().endsWith('/api/bookings') &&
        res.request().method() === 'POST' &&
        res.status() === 500,
    );
    await page.getByRole('button', { name: 'Gửi yêu cầu cứu hộ' }).click();
    const firstMediaRes = await firstMediaResPromise;
    expect(firstMediaRes.status()).toBe(200);
    const firstMediaJson = (await firstMediaRes.json()) as Array<{ url: string; type: string }>;
    recordUploadedMedia(firstMediaJson);
    expect(firstMediaJson).toHaveLength(1);
    expect(firstMediaJson[0]?.type).toBe('IMAGE');

    await failedCreatePromise;
    await expect(page.getByText(/Transient booking error|Hệ thống đang gặp sự cố/i)).toBeVisible();
    await page.unroute('**/api/bookings');
    await expect(page.getByText(/Đã tải lên/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Gửi yêu cầu cứu hộ' })).toBeEnabled();

    // Now attach real .mp4 video and fail the upload once
    await mediaInput.setInputFiles({
      name: 'issue-clip.mp4',
      mimeType: 'video/mp4',
      buffer: TINY_MP4_BUFFER,
    });
    await expect(page.getByText('issue-clip.mp4')).toBeVisible();

    await page.route('**/api/media', async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Simulated upload failure' }),
      });
    });

    await page.getByRole('button', { name: 'Gửi yêu cầu cứu hộ' }).click();

    // Verify form values + already uploaded image preserved while failed video shows retry button
    await expect(page.getByLabel(/Hãng xe/i)).toHaveValue('Honda');
    await expect(page.getByLabel(/Dòng xe/i)).toHaveValue('Wave Alpha');
    await expect(page.getByLabel(/Biển số xe/i)).toHaveValue('59A1-111.22');
    await expect(page.getByLabel(/Mô tả sự cố/i)).toHaveValue('Chết máy sau khi lội nước');
    await expect(page.getByText(/issue-photo\.png/)).toBeVisible();
    await expect(page.getByText(/Đã tải lên/)).toHaveCount(1);
    const retryBtn = page.getByRole('button', { name: 'Thử lại' });
    await expect(retryBtn).toBeVisible();

    // Unroute failure and retry ONLY the failed video
    await page.unroute('**/api/media');
    let mediaCallCount = 0;
    page.on('request', (req) => {
      if (req.url().includes('/api/media') && req.method() === 'POST') {
        mediaCallCount += 1;
      }
    });

    const retryMediaResPromise = page.waitForResponse(
      (res) => res.url().includes('/api/media') && res.request().method() === 'POST',
    );
    await retryBtn.click();
    const retryMediaRes = await retryMediaResPromise;
    expect(retryMediaRes.status()).toBe(200);
    const videoJson = (await retryMediaRes.json()) as Array<{ url: string; type: string }>;
    recordUploadedMedia(videoJson);
    expect(videoJson).toHaveLength(1);
    expect(videoJson[0]?.type).toBe('VIDEO');
    expect(videoJson[0]?.url).toContain('booking-videos');
    expect(mediaCallCount).toBe(1);

    await expect(page.getByText(/Đã tải lên/)).toHaveCount(2);

    // Final submit creates booking WITHOUT re-uploading either media item
    const createPromise = page.waitForResponse(
      (res) => res.url().endsWith('/api/bookings') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Gửi yêu cầu cứu hộ' }).click();
    const createRes = await createPromise;
    expect(createRes.status()).toBe(201);
    expect(mediaCallCount).toBe(1);
  });

  test('concurrent 2-tab booking creation (201 + 409) & network timeout recovery without duplicates', async ({
    context,
  }) => {
    test.setTimeout(90_000);
    runFixtureCmd('setup-provider-candidate', PROVIDER_EMAIL, '10.768', '106.685', '10');

    const tab1 = await context.newPage();
    await loginThroughUi(tab1, CUSTOMER_EMAIL);
    await expect(tab1).toHaveURL(/\/customer$/);

    await tab1.getByRole('button', { name: 'Yêu cầu cứu hộ' }).click();
    const forwardPromise = tab1.waitForResponse(
      (res) =>
        res.url().includes('api.mapbox.com/search/geocode/v6/forward') && res.status() === 200,
    );
    await tab1.getByLabel('Địa điểm cứu hộ').fill('227 Nguyễn Văn Cừ, Hồ Chí Minh');
    await forwardPromise;
    await tab1.getByRole('option').first().click();
    await tab1.getByRole('button', { name: /Tiếp tục/i }).click();
    await expect(tab1).toHaveURL(/\/customer\/rescue\/details$/);

    // Part A: Second tab shares draft via sessionStorage/localStorage draft or sets location and opens details
    const tab2 = await context.newPage();
    await tab2.goto('/customer/rescue');
    const fwd2 = tab2.waitForResponse(
      (res) =>
        res.url().includes('api.mapbox.com/search/geocode/v6/forward') && res.status() === 200,
    );
    await tab2.getByLabel('Địa điểm cứu hộ').fill('227 Nguyễn Văn Cừ, Hồ Chí Minh');
    await fwd2;
    await tab2.getByRole('option').first().click();
    await tab2.getByRole('button', { name: /Tiếp tục/i }).click();
    await expect(tab2).toHaveURL(/\/customer\/rescue\/details$/);

    await tab1.getByLabel(/Hãng xe/i).fill('Honda');
    await tab1.getByLabel(/Dòng xe/i).fill('Lead');
    await tab1.getByLabel(/Mô tả sự cố/i).fill('Đề không lên tab 1');

    await tab2.getByLabel(/Hãng xe/i).fill('Yamaha');
    await tab2.getByLabel(/Dòng xe/i).fill('Janus');
    await tab2.getByLabel(/Mô tả sự cố/i).fill('Đề không lên tab 2');

    const res1Promise = tab1.waitForResponse(
      (res) => res.url().endsWith('/api/bookings') && res.request().method() === 'POST',
    );
    const res2Promise = tab2.waitForResponse(
      (res) => res.url().endsWith('/api/bookings') && res.request().method() === 'POST',
    );

    await Promise.all([
      tab1.getByRole('button', { name: 'Gửi yêu cầu cứu hộ' }).click(),
      tab2.getByRole('button', { name: 'Gửi yêu cầu cứu hộ' }).click(),
    ]);

    const [res1, res2] = await Promise.all([res1Promise, res2Promise]);
    const statuses = [res1.status(), res2.status()].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    await expect(tab1).toHaveURL(/\/customer\/bookings\/[a-f0-9-]+$/i, { timeout: 15_000 });
    await expect(tab2).toHaveURL(/\/customer\/bookings\/[a-f0-9-]+$/i, { timeout: 15_000 });
    expect(tab1.url()).toBe(tab2.url());
    await tab2.close();

    // Part B: Timeout after Backend already persisted the booking -> auto recovers without duplicate
    runFixtureCmd('delete-fixture-bookings', CUSTOMER_EMAIL);

    await tab1.goto('/customer/rescue');
    const fwd3 = tab1.waitForResponse(
      (res) =>
        res.url().includes('api.mapbox.com/search/geocode/v6/forward') && res.status() === 200,
    );
    await tab1.getByLabel('Địa điểm cứu hộ').fill('227 Nguyễn Văn Cừ, Hồ Chí Minh');
    await fwd3;
    await tab1.getByRole('option').first().click();
    await tab1.getByRole('button', { name: /Tiếp tục/i }).click();

    await tab1.getByLabel(/Hãng xe/i).fill('Suzuki');
    await tab1.getByLabel(/Dòng xe/i).fill('Raider');
    await tab1.getByLabel(/Mô tả sự cố/i).fill('Timeout recovery check');

    let serverCreatedBookingId = '';
    await tab1.route('**/api/bookings', async (route) => {
      if (route.request().method() === 'POST') {
        const backendRes = await route.fetch();
        const json = (await backendRes.json()) as { id: string };
        serverCreatedBookingId = json.id;
        await route.abort('timedout');
        return;
      }
      await route.continue();
    });

    const activeRecoveryPromise = tab1.waitForResponse(
      (res) => res.url().includes('/api/bookings/active') && res.request().method() === 'GET',
    );
    await tab1.getByRole('button', { name: 'Gửi yêu cầu cứu hộ' }).click();
    await activeRecoveryPromise;

    await expect(tab1).toHaveURL(new RegExp(`/customer/bookings/${serverCreatedBookingId}$`), {
      timeout: 15_000,
    });
    await expect(tab1.getByText(/Timeout recovery check/i)).toBeVisible();
  });

  test('WebSocket disconnect and reconnect restores subscription and proactively refetches missed offers', async ({
    context,
    page,
  }) => {
    test.setTimeout(90_000);
    runFixtureCmd('setup-provider-candidate', PROVIDER_EMAIL, '10.768', '106.685', '10');

    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 10.7629, longitude: 106.6821 });

    let dropActiveWs = false;
    const activeWsRef: { current: WebSocketRoute | null } = { current: null };
    await page.routeWebSocket('**/ws', (ws) => {
      if (dropActiveWs) {
        ws.close({ code: 4000, reason: 'simulated offline' });
        return;
      }
      const server = ws.connectToServer();
      activeWsRef.current = ws;
      ws.onMessage((msg) => server.send(msg));
      server.onMessage((msg) => ws.send(msg));
      ws.onClose((code, reason) => server.close({ code, reason }));
      server.onClose((code, reason) => ws.close({ code, reason }));
    });

    await loginThroughUi(page, CUSTOMER_EMAIL);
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

    const wsConnections: Array<{ url: string; sentFrames: string[] }> = [];
    page.on('websocket', (ws) => {
      if (ws.url().includes('/ws')) {
        const entry = { url: ws.url(), sentFrames: [] as string[] };
        wsConnections.push(entry);
        ws.on('framesent', (frame) => {
          if (typeof frame.payload === 'string') {
            entry.sentFrames.push(frame.payload);
          }
        });
      }
    });

    await page.getByLabel(/Hãng xe/i).fill('Honda');
    await page.getByLabel(/Dòng xe/i).fill('Vision');
    await page.getByLabel(/Mô tả sự cố/i).fill('WS reconnect verification');

    const createPromise = page.waitForResponse(
      (res) => res.url().endsWith('/api/bookings') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Gửi yêu cầu cứu hộ' }).click();
    const created = (await (await createPromise).json()) as { id: string };

    await expect(page).toHaveURL(new RegExp(`/customer/bookings/${created.id}$`));
    await expect(page.getByText('Vòng 1/3 · Phạm vi 3 km')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/Đang đồng bộ dự phòng/)).toHaveCount(0, { timeout: 10_000 });

    const beforeWsCount = wsConnections.length;

    // Force-drop active WS tunnel and keep WS offline briefly while provider accepts the offer
    dropActiveWs = true;
    activeWsRef.current?.close({ code: 4000, reason: 'simulated drop' });
    await expect(page.getByText(/Đang đồng bộ dự phòng/)).toBeVisible({ timeout: 10_000 });

    runFixtureCmd('provider-accept-offer', PROVIDER_EMAIL, created.id);

    const offersRefetchPromise = page.waitForResponse(
      (res) =>
        res.url().includes(`/api/bookings/${created.id}/offers`) &&
        res.request().method() === 'GET',
    );
    dropActiveWs = false;

    await offersRefetchPromise;
    await expect(page.getByText(/Đang đồng bộ dự phòng/)).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByText('Gara E2E MotoFix')).toBeVisible({ timeout: 15_000 });

    // Verify reconnect created a new WS session and subscribed to /topic/bookings/{id} once (no duplicate sub)
    expect(wsConnections.length).toBeGreaterThan(beforeWsCount);
    const reconnectedWs = wsConnections[wsConnections.length - 1];
    const bookingSubFrames = reconnectedWs.sentFrames.filter(
      (f) => f.startsWith('SUBSCRIBE') && f.includes(`destination:/topic/bookings/${created.id}`),
    );
    expect(bookingSubFrames).toHaveLength(1);
  });
});
