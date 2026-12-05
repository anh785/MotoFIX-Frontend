import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'E2ePhase1@Password!';
const CUSTOMER_EMAIL = 'e2e.customer.phase1@motofix.test';
const PROVIDER_EMAIL = 'e2e.provider.phase1@motofix.test';
const ADMIN_EMAIL = 'e2e.admin.phase1@motofix.test';
const ADMIN2_EMAIL = 'e2e.admin2.phase9@motofix.test';

const ARTIFACT_DIR =
  'C:/Users/Admin/.gemini/antigravity/brain/dca07db2-2fde-4723-b247-93f1c5d99fcb';
const SCRATCH_MEDIA_FILE = path.join(ARTIFACT_DIR, 'scratch', 'e2e-uploaded-media.json');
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

function recordUploadedMedia(
  items: Array<{ url?: string; type?: string; objectPath?: string; mediaType?: string }>,
): void {
  const valid = items
    .map((it) => ({
      url: it.objectPath ?? it.url ?? '',
      type: it.mediaType ?? it.type ?? 'IMAGE',
    }))
    .filter(
      (it) =>
        it.url.includes('/storage/v1/object/public/') || it.url.startsWith('provider-documents/'),
    );
  if (valid.length === 0) return;
  console.log(`E2E_UPLOADED_MEDIA_URLS= ${JSON.stringify(valid)}`);
  try {
    fs.mkdirSync(path.dirname(SCRATCH_MEDIA_FILE), { recursive: true });
    let existing: Array<{ url?: string; type?: string }> = [];
    if (fs.existsSync(SCRATCH_MEDIA_FILE)) {
      existing = JSON.parse(fs.readFileSync(SCRATCH_MEDIA_FILE, 'utf8')) as Array<{
        url?: string;
        type?: string;
      }>;
    }
    fs.writeFileSync(SCRATCH_MEDIA_FILE, JSON.stringify([...existing, ...valid], null, 2));
  } catch {
    // Best-effort tracking
  }
}

async function loginThroughUi(page: Page, email: string, password = PASSWORD): Promise<void> {
  await page.goto('/login');
  await page.getByLabel(/Email/i).fill(email);
  await page.getByPlaceholder('Nhập mật khẩu').fill(password);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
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

async function getPendingSummary(
  adminToken: string,
): Promise<{ totalElements: number; totalPages: number }> {
  const res = await fetch('http://localhost:8080/api/admin/providers/pending?page=0&size=10', {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  expect(res.status).toBe(200);
  const data = (await res.json()) as {
    totalElements?: number;
    totalPages?: number;
    page?: { totalElements?: number; totalPages?: number };
  };
  return {
    totalElements: data.page?.totalElements ?? data.totalElements ?? 0,
    totalPages: data.page?.totalPages ?? data.totalPages ?? 1,
  };
}

async function findPendingUiPageForProvider(
  adminToken: string,
  providerId: string,
): Promise<number> {
  const hint = Number(runFixtureCmd('find-pending-page', providerId, '10'));
  if (!Number.isInteger(hint) || hint < 0) {
    throw new Error(`Provider ${providerId} not found in pending table`);
  }

  const probe = async (pageNum: number): Promise<boolean> => {
    if (pageNum < 0) return false;
    const res = await fetch(
      `http://localhost:8080/api/admin/providers/pending?page=${pageNum}&size=10`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    if (!res.ok) return false;
    const data = (await res.json()) as { content?: Array<{ id: string }> };
    return (data.content ?? []).some((p) => p.id === providerId);
  };

  if (await probe(hint)) return hint;
  for (let delta = 1; delta <= 4; delta += 1) {
    if (await probe(hint - delta)) return hint - delta;
    if (await probe(hint + delta)) return hint + delta;
  }

  throw new Error(`Provider ${providerId} not found near hinted page ${hint}`);
}

test.describe('Phase 09 LIVE – Admin Provider Moderation & Permissions E2E', () => {
  test.beforeEach(() => {
    runFixtureCmd('setup');
  });

  test('two-context lifecycle: Customer registers provider -> Admin inspects & rejects -> Customer resubmits -> Admin approves -> Provider switches role offline -> GPS & online + desktop screenshots', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const regEmail = `e2e.phase9reg.${Date.now()}@motofix.test`;
    const regPhone = `0918${String(Date.now()).slice(-6)}`;
    const adminToken = await loginApiForToken('http://localhost:8080', ADMIN_EMAIL);
    const baseline = await getPendingSummary(adminToken);

    const customerCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await customerCtx.grantPermissions(['geolocation']);
    await customerCtx.setGeolocation({ latitude: 10.768, longitude: 106.685, accuracy: 15 });

    const customerPage = await customerCtx.newPage();
    const adminPage = await adminCtx.newPage();

    try {
      // 1. Fresh Customer registers account + submits Provider profile via React UI
      await customerPage.goto('/register');
      await customerPage.getByLabel(/Họ và tên/i).fill('Nguyễn Minh Thợ Phase 09');
      await customerPage.getByLabel(/Email/i).fill(regEmail);
      await customerPage.getByLabel(/Số điện thoại/i).fill(regPhone);
      await customerPage.getByLabel('Mật khẩu*', { exact: true }).fill(PASSWORD);
      await customerPage.getByLabel(/Xác nhận mật khẩu/i).fill(PASSWORD);
      await customerPage.getByRole('button', { name: 'Đăng ký tài khoản' }).click();
      await expect(customerPage).toHaveURL(/\/login$/);

      await loginThroughUi(customerPage, regEmail);
      await expect(customerPage).toHaveURL(/\/customer$/, { timeout: 15_000 });

      await customerPage.goto('/customer/provider-register');
      await customerPage.getByLabel(/Tên cơ sở/i).fill('Tiệm Sửa Xe Phase09');

      const docUploadPromise = customerPage.waitForResponse(
        (res) =>
          res.url().includes('/api/providers/documents') && res.request().method() === 'POST',
      );
      await customerPage.locator('#provider-id-doc').setInputFiles({
        name: 'cccd-phase09.png',
        mimeType: 'image/png',
        buffer: Buffer.from(TINY_PNG_BASE64, 'base64'),
      });
      const docUploadRes = await docUploadPromise;
      expect(docUploadRes.status()).toBe(200);
      const uploadedDoc = (await docUploadRes.json()) as {
        objectPath: string;
        mediaType: string;
      };
      expect(uploadedDoc.objectPath).toMatch(/^provider-documents\//);
      recordUploadedMedia([uploadedDoc]);

      const revPromise = customerPage.waitForResponse(
        (res) =>
          res.url().includes('api.mapbox.com/search/geocode/v6/reverse') && res.status() === 200,
      );
      await customerPage.getByRole('button', { name: 'GPS', exact: true }).click();
      await revPromise;
      await expect(customerPage.getByText(/Tọa độ cơ sở:/i)).toBeVisible({ timeout: 15_000 });
      await expect(customerPage.getByRole('textbox', { name: 'Địa chỉ cơ sở*' })).not.toHaveValue(
        '',
        {
          timeout: 10_000,
        },
      );

      const registerProvPromise = customerPage.waitForResponse(
        (res) => res.url().endsWith('/api/providers/register') && res.request().method() === 'POST',
      );
      await customerPage.getByRole('button', { name: 'Gửi hồ sơ đăng ký thợ' }).click();
      const registerProvRes = await registerProvPromise;
      expect(registerProvRes.status()).toBe(201);
      const createdProfile = (await registerProvRes.json()) as { id: string };
      await expect(customerPage.getByText('Đang chờ duyệt')).toBeVisible();

      // 2. Admin logs in -> verifies red theme, no bell/WS badge, real KPI count incremented by +1
      await loginThroughUi(adminPage, ADMIN_EMAIL);
      await expect(adminPage).toHaveURL(/\/admin$/, { timeout: 15_000 });
      await expect(adminPage.locator('body')).toHaveAttribute('data-theme', 'admin');
      const primaryColor = await adminPage.evaluate(() =>
        getComputedStyle(document.body).getPropertyValue('--primary').trim().toLowerCase(),
      );
      expect(primaryColor).toBe('#e53935');
      await expect(adminPage.getByRole('button', { name: /Thông báo/i })).toHaveCount(0);
      await expect(adminPage.getByText(/Realtime:/i)).toHaveCount(0);

      await expect(adminPage.getByTestId('admin-pending-count')).toHaveText(
        String(baseline.totalElements + 1),
        { timeout: 15_000 },
      );
      await expect(adminPage.getByText(ADMIN_EMAIL)).toBeVisible();
      await adminPage.screenshot({
        path: `${ARTIFACT_DIR}/phase09-admin-dashboard-desktop.png`,
        fullPage: false,
      });

      // 3. Navigate to /admin/providers -> open target fixture row -> verify map + doc zoom -> reject with reason
      await adminPage.getByRole('button', { name: 'Đến trang xét duyệt' }).click();
      await expect(adminPage).toHaveURL(/\/admin\/providers/);

      const targetPage = await findPendingUiPageForProvider(adminToken, createdProfile.id);
      expect(targetPage).toBe(0);
      if (targetPage > 0) {
        await adminPage.goto(`/admin/providers?page=${targetPage}`);
      }

      const row = adminPage.locator('table tbody tr', { hasText: 'Tiệm Sửa Xe Phase09' }).first();
      await expect(row).toBeVisible({ timeout: 15_000 });
      await adminPage.screenshot({
        path: `${ARTIFACT_DIR}/phase09-admin-pending-desktop.png`,
        fullPage: false,
      });

      const signedDocPromise = adminPage.waitForResponse(
        (res) =>
          res
            .url()
            .includes(
              `/api/admin/providers/${createdProfile.id}/documents/id-document/signed-url`,
            ) && res.request().method() === 'GET',
      );
      await row.getByRole('button', { name: 'Xem chi tiết' }).click();
      const signedDocRes = await signedDocPromise;
      expect(signedDocRes.status()).toBe(200);
      const signedDocBody = (await signedDocRes.json()) as {
        url: string;
        expiresInSeconds: number;
      };
      expect(signedDocBody.url).toContain('token=');
      expect(signedDocBody.expiresInSeconds).toBeGreaterThan(0);

      // Verify private bucket security: unauth=401, customer=403, direct public URL=400
      const customerRegToken = await loginApiForToken('http://localhost:8080', regEmail);
      const unauthAdminSigned = await fetch(
        `http://localhost:8080/api/admin/providers/${createdProfile.id}/documents/id-document/signed-url`,
      );
      expect(unauthAdminSigned.status).toBe(401);

      const custAdminSigned = await fetch(
        `http://localhost:8080/api/admin/providers/${createdProfile.id}/documents/id-document/signed-url`,
        { headers: { Authorization: `Bearer ${customerRegToken}` } },
      );
      expect(custAdminSigned.status).toBe(403);

      const unauthMySigned = await fetch(
        'http://localhost:8080/api/providers/me/documents/id-document/signed-url',
      );
      expect(unauthMySigned.status).toBe(401);

      const ownerMySigned = await fetch(
        'http://localhost:8080/api/providers/me/documents/id-document/signed-url',
        { headers: { Authorization: `Bearer ${customerRegToken}` } },
      );
      expect(ownerMySigned.status).toBe(200);

      const supabaseBase = signedDocBody.url.split('/storage/v1/')[0];
      const publicDirectRes = await fetch(
        `${supabaseBase}/storage/v1/object/public/${uploadedDoc.objectPath}`,
      );
      expect(publicDirectRes.status).toBeGreaterThanOrEqual(400);

      const reviewDialog = adminPage.getByRole('dialog', { name: 'Chi tiết hồ sơ xét duyệt' });
      await expect(reviewDialog).toBeVisible();
      await expect(
        reviewDialog.getByText('Thợ không cung cấp giấy phép kinh doanh.'),
      ).toBeVisible();

      const idImg = reviewDialog.getByAltText(/CCCD\/CMND/i);
      await expect(idImg).toBeVisible();
      await expect
        .poll(async () => idImg.evaluate((el: HTMLImageElement) => el.naturalWidth > 0))
        .toBe(true);

      await adminPage.screenshot({
        path: `${ARTIFACT_DIR}/phase09-admin-review-modal-desktop.png`,
        fullPage: false,
      });

      // Zoom image modal check
      await reviewDialog.getByRole('button', { name: 'Phóng to ảnh' }).first().click();
      const zoomDialog = adminPage.getByRole('dialog', { name: 'Ảnh CCCD / CMND' });
      await expect(zoomDialog).toBeVisible();
      await zoomDialog.getByRole('button', { name: 'Đóng ảnh' }).click();
      await expect(zoomDialog).toHaveCount(0);

      // Reject with real API call
      await reviewDialog.getByRole('button', { name: 'Từ chối hồ sơ' }).click();
      const rejectDialog = adminPage.getByRole('dialog', { name: 'Từ chối hồ sơ thợ sửa xe' });
      await rejectDialog.getByLabel(/Lý do từ chối/i).fill('Ảnh CCCD bị mờ góc phải Phase 09');
      const rejectPromise = adminPage.waitForResponse(
        (res) => res.url().includes('/reject') && res.request().method() === 'PATCH',
      );
      await rejectDialog.getByRole('button', { name: 'Xác nhận từ chối' }).click();
      expect((await rejectPromise).status()).toBe(200);
      await expect(adminPage.getByText(/Đã từ chối hồ sơ/i)).toBeVisible();
      await expect(
        adminPage.locator('table tbody tr', { hasText: 'Tiệm Sửa Xe Phase09' }),
      ).toHaveCount(0);

      // 4. Customer sees REJECTED & real reason -> updates & resubmits -> becomes PENDING
      await customerPage.reload();
      await expect(customerPage.getByText('Bị từ chối')).toBeVisible({ timeout: 15_000 });
      await expect(customerPage.getByText(/Ảnh CCCD bị mờ góc phải Phase 09/)).toBeVisible();

      await customerPage.getByLabel(/Tên cơ sở/i).fill('Tiệm Sửa Xe Phase09 Approved');
      await customerPage.getByRole('button', { name: 'Lưu và gửi duyệt lại' }).click();
      const updateConfirm = customerPage.getByRole('dialog');
      await expect(updateConfirm).toBeVisible();
      const resubmitPromise = customerPage.waitForResponse(
        (res) => res.url().endsWith('/api/providers/me') && res.request().method() === 'PUT',
      );
      await updateConfirm.getByRole('button', { name: 'Xác nhận cập nhật' }).click();
      expect((await resubmitPromise).status()).toBe(200);
      await expect(customerPage.getByText('Đang chờ duyệt')).toBeVisible({ timeout: 15_000 });

      // 5. Admin locates resubmitted profile on page 0 -> approves -> Customer polls APPROVED, switches role (offline), updates GPS & goes online
      const resubmittedPage = await findPendingUiPageForProvider(adminToken, createdProfile.id);
      expect(resubmittedPage).toBe(0);
      if (resubmittedPage === targetPage) {
        await adminPage.getByRole('button', { name: 'Làm mới dữ liệu' }).click();
      } else {
        await adminPage.goto(`/admin/providers?page=${resubmittedPage}`);
      }

      const resubRow = adminPage
        .locator('table tbody tr', { hasText: 'Tiệm Sửa Xe Phase09 Approved' })
        .first();
      await expect(resubRow).toBeVisible({ timeout: 15_000 });
      await resubRow.getByRole('button', { name: 'Xem chi tiết' }).click();

      const approveReviewDialog = adminPage.getByRole('dialog', {
        name: 'Chi tiết hồ sơ xét duyệt',
      });
      await expect(approveReviewDialog).toBeVisible();
      await approveReviewDialog.getByRole('button', { name: 'Phê duyệt hồ sơ' }).click();

      const approveConfirm = adminPage.getByRole('dialog', { name: 'Xác nhận phê duyệt hồ sơ' });
      await expect(approveConfirm.getByText(/Tiệm Sửa Xe Phase09 Approved/)).toBeVisible();
      const approvePromise = adminPage.waitForResponse(
        (res) => res.url().includes('/approve') && res.request().method() === 'PATCH',
      );
      await approveConfirm.getByRole('button', { name: 'Xác nhận phê duyệt' }).click();
      expect((await approvePromise).status()).toBe(200);
      await expect(adminPage.getByText(/Đã phê duyệt hồ sơ/i)).toBeVisible();

      // Customer sees APPROVED via polling without F5, navigates via SPA link to account, switches role via real API
      await expect(customerPage.getByText('Đã phê duyệt')).toBeVisible({ timeout: 20_000 });
      await customerPage.getByRole('link', { name: 'Quay lại tài khoản' }).click();
      await expect(customerPage).toHaveURL(/\/customer\/account$/);
      const switchBtn = customerPage.getByRole('button', { name: /Sang chế độ Thợ/i });
      await expect(switchBtn).toBeVisible({ timeout: 15_000 });
      const switchPromise = customerPage.waitForResponse(
        (res) =>
          res.url().endsWith('/api/users/me/current-role') && res.request().method() === 'PATCH',
      );
      await switchBtn.click();
      expect((await switchPromise).status()).toBe(200);
      await expect(customerPage).toHaveURL(/\/provider$/, { timeout: 15_000 });

      const activeSwitch = customerPage.getByRole('switch', { name: 'Bật tắt nhận đơn' });
      await expect(activeSwitch).toHaveAttribute('aria-checked', 'false', { timeout: 15_000 });

      await customerCtx.setGeolocation({ latitude: 10.768, longitude: 106.685, accuracy: 18 });
      const gpsPutPromise = customerPage.waitForResponse(
        (res) =>
          res.url().endsWith('/api/providers/me/location') && res.request().method() === 'PUT',
      );
      const activePatchPromise = customerPage.waitForResponse(
        (res) =>
          res.url().endsWith('/api/providers/me/active') && res.request().method() === 'PATCH',
      );
      await activeSwitch.click();
      expect((await gpsPutPromise).status()).toBe(200);
      expect((await activePatchPromise).status()).toBe(200);
      await expect(activeSwitch).toHaveAttribute('aria-checked', 'true', { timeout: 15_000 });
    } finally {
      await customerCtx.close();
      await adminCtx.close();
    }
  });

  test('edge cases part 1: AuthZ 401/403, pagination & out-of-range auto-decrement, empty state, reject validation & responsive', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    runFixtureCmd('seed-pending-providers', '12');

    const adminToken = await loginApiForToken('http://localhost:8080', ADMIN_EMAIL);
    const custToken = await loginApiForToken('http://localhost:8080', CUSTOMER_EMAIL);
    const provToken = await loginApiForToken('http://localhost:8080', PROVIDER_EMAIL);

    const fixture1Id = runFixtureCmd('get-provider-id', 'e2e.pending1.phase9@motofix.test');
    expect(fixture1Id).toBeTruthy();

    // Verify real unauthenticated Backend API rejection (401)
    const unauthApiRes = await fetch(
      'http://localhost:8080/api/admin/providers/pending?page=0&size=10',
    );
    expect(unauthApiRes.status).toBe(401);

    // Real AuthZ checks (403) with Customer & Provider tokens
    const randomUuid = '00000000-0000-0000-0000-000000000001';
    for (const tok of [custToken, provToken]) {
      const listRes = await fetch('http://localhost:8080/api/admin/providers/pending', {
        headers: { Authorization: `Bearer ${tok}` },
      });
      expect(listRes.status).toBe(403);

      const appRes = await fetch(
        `http://localhost:8080/api/admin/providers/${randomUuid}/approve`,
        {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${tok}` },
        },
      );
      expect(appRes.status).toBe(403);

      const rejRes = await fetch(`http://localhost:8080/api/admin/providers/${randomUuid}/reject`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tok}`,
        },
        body: JSON.stringify({ reason: 'Unauthorized attempt' }),
      });
      expect(rejRes.status).toBe(403);
    }

    const anonCtx = await browser.newContext();
    const customerCtx = await browser.newContext();
    const providerCtx = await browser.newContext();
    const admin1Ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });

    const anonPage = await anonCtx.newPage();
    const customerPage = await customerCtx.newPage();
    const providerPage = await providerCtx.newPage();
    const admin1Page = await admin1Ctx.newPage();

    try {
      // Guard: anonymous, Customer, Provider blocked from Admin UI routes
      await anonPage.goto('/admin/providers');
      await expect(anonPage).toHaveURL(/\/login$/);

      await loginThroughUi(customerPage, CUSTOMER_EMAIL);
      await expect(customerPage).toHaveURL(/\/customer$/, { timeout: 15_000 });
      await customerPage.goto('/admin');
      await expect(customerPage).toHaveURL(/\/forbidden$/);
      await customerPage.goto('/admin/providers');
      await expect(customerPage).toHaveURL(/\/forbidden$/);

      await loginThroughUi(providerPage, PROVIDER_EMAIL);
      await expect(providerPage).toHaveURL(/\/provider$/, { timeout: 15_000 });
      await providerPage.goto('/admin/providers');
      await expect(providerPage).toHaveURL(/\/forbidden$/);

      // Admin1 opens /admin/providers -> live pagination, F5 persistence & responsive check across 360..1440px
      await loginThroughUi(admin1Page, ADMIN_EMAIL);
      await expect(admin1Page).toHaveURL(/\/admin$/, { timeout: 15_000 });
      await admin1Page.goto('/admin/providers');

      const summary = await getPendingSummary(adminToken);
      expect(summary.totalElements).toBeGreaterThanOrEqual(12);
      expect(summary.totalPages).toBeGreaterThanOrEqual(2);

      await expect(
        admin1Page.getByText(`Trang 1 / ${summary.totalPages} (${summary.totalElements} hồ sơ)`),
      ).toBeVisible({ timeout: 15_000 });

      for (const width of [360, 390, 768, 1024, 1440]) {
        await admin1Page.setViewportSize({ width, height: 844 });
        const overflow = await admin1Page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        );
        expect(overflow, `Admin pending providers overflow at ${width}px`).toBe(false);
        if (width === 390) {
          await admin1Page.screenshot({
            path: `${ARTIFACT_DIR}/phase09-admin-pending-mobile.png`,
            fullPage: false,
          });
        }
      }
      await admin1Page.setViewportSize({ width: 1440, height: 900 });

      await admin1Page.getByRole('button', { name: 'Trang sau' }).click();
      await expect(admin1Page).toHaveURL(/page=1/);
      await expect(admin1Page.getByText(/Trang 2 \//)).toBeVisible({ timeout: 15_000 });
      await admin1Page.reload();
      await expect(admin1Page.getByText(/Trang 2 \//)).toBeVisible({ timeout: 15_000 });

      // Out-of-range page auto-decrements cleanly down to valid page
      await admin1Page.goto('/admin/providers?page=99999');
      await expect(admin1Page).not.toHaveURL(/page=99999/, { timeout: 15_000 });
      await expect(admin1Page.getByRole('button', { name: 'Xem chi tiết' }).first()).toBeVisible({
        timeout: 15_000,
      });

      // Reject form validation edge cases on fixture #01 (`Gara Cho Duyet #01`)
      const f1Page = await findPendingUiPageForProvider(adminToken, fixture1Id);
      await admin1Page.goto(`/admin/providers?page=${f1Page}`);
      await admin1Page
        .locator('table tbody tr', { hasText: 'Gara Cho Duyet #01' })
        .first()
        .getByRole('button', { name: 'Xem chi tiết' })
        .click();

      const reviewModal = admin1Page.getByRole('dialog', { name: 'Chi tiết hồ sơ xét duyệt' });
      await reviewModal.getByRole('button', { name: 'Từ chối hồ sơ' }).click();
      const rejModal = admin1Page.getByRole('dialog', { name: 'Từ chối hồ sơ thợ sửa xe' });
      const reasonInput = rejModal.getByLabel(/Lý do từ chối/i);

      await rejModal.getByRole('button', { name: 'Xác nhận từ chối' }).click();
      await expect(rejModal.getByText('Vui lòng nhập lý do từ chối hồ sơ.')).toBeVisible();

      await reasonInput.fill('     ');
      await rejModal.getByRole('button', { name: 'Xác nhận từ chối' }).click();
      await expect(rejModal.getByText('Vui lòng nhập lý do từ chối hồ sơ.')).toBeVisible();

      await reasonInput.fill('x'.repeat(501));
      await rejModal.getByRole('button', { name: 'Xác nhận từ chối' }).click();
      await expect(
        rejModal.getByText('Lý do từ chối không được vượt quá 500 ký tự.'),
      ).toBeVisible();

      // 500 chars passes both Frontend RejectProviderRequest validation and Backend VARCHAR(500) -> succeeds 200
      const reason500 = 'y'.repeat(500);
      await reasonInput.fill(reason500);
      await expect(rejModal.getByText('500/500 ký tự')).toBeVisible();
      await expect(rejModal.getByText('Lý do từ chối không được vượt quá 500 ký tự.')).toHaveCount(
        0,
      );
      const rej500Promise = admin1Page.waitForResponse((res) =>
        res.url().includes(`/providers/${fixture1Id}/reject`),
      );
      await rejModal.getByRole('button', { name: 'Xác nhận từ chối' }).click();
      const rej500Res = await rej500Promise;
      expect(rej500Res.status()).toBe(200);
      const rej500Body = (await rej500Res.json()) as {
        approvalStatus: string;
        rejectionReason: string;
      };
      expect(rej500Body.approvalStatus).toBe('REJECTED');
      expect(rej500Body.rejectionReason).toBe(reason500);
      await expect(admin1Page.getByText(/Đã từ chối hồ sơ/i)).toBeVisible({ timeout: 15_000 });

      // Scoped UI empty-state verification (unrouted cleanly right after)
      await admin1Page.route('**/api/admin/providers/pending*', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            content: [],
            number: 0,
            size: 10,
            totalElements: 0,
            totalPages: 0,
            first: true,
            last: true,
          }),
        });
      });
      await admin1Page.goto('/admin/providers');
      await expect(admin1Page.getByText('Hiện không có hồ sơ chờ xét duyệt')).toBeVisible({
        timeout: 15_000,
      });
      await admin1Page.unroute('**/api/admin/providers/pending*');
    } finally {
      await anonCtx.close();
      await customerCtx.close();
      await providerCtx.close();
      await admin1Ctx.close();
    }
  });

  test('edge cases part 2: two-admin concurrency conflict, BroadcastChannel sync, timeout reconciliation, account/profile/logout & zero storage leaks', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    runFixtureCmd('create-second-admin');
    runFixtureCmd('seed-pending-providers', '3');

    const adminToken = await loginApiForToken('http://localhost:8080', ADMIN_EMAIL);
    const fixture2Id = runFixtureCmd('get-provider-id', 'e2e.pending2.phase9@motofix.test');
    const fixture3Id = runFixtureCmd('get-provider-id', 'e2e.pending3.phase9@motofix.test');
    expect(fixture2Id).toBeTruthy();
    expect(fixture3Id).toBeTruthy();

    const admin1Ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const admin2Ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const admin1Page = await admin1Ctx.newPage();
    const admin1Tab2 = await admin1Ctx.newPage();
    const admin2Page = await admin2Ctx.newPage();

    try {
      await loginThroughUi(admin1Page, ADMIN_EMAIL);
      await expect(admin1Page).toHaveURL(/\/admin$/, { timeout: 15_000 });

      await loginThroughUi(admin2Page, ADMIN2_EMAIL);
      await expect(admin2Page).toHaveURL(/\/admin$/, { timeout: 15_000 });

      // Two-Admin concurrent conflict + second tab BroadcastChannel sync on fixture #02 (`Gara Cho Duyet #02`)
      const f2Page = await findPendingUiPageForProvider(adminToken, fixture2Id);
      await admin1Page.goto(`/admin/providers?page=${f2Page}`);
      await admin1Tab2.goto(`/admin/providers?page=${f2Page}`);
      await expect(
        admin1Tab2.locator('table tbody tr', { hasText: 'Gara Cho Duyet #02' }).first(),
      ).toBeVisible({ timeout: 15_000 });
      await admin2Page.goto(`/admin/providers?page=${f2Page}`);

      await admin1Page
        .locator('table tbody tr', { hasText: 'Gara Cho Duyet #02' })
        .first()
        .getByRole('button', { name: 'Xem chi tiết' })
        .click();
      await admin2Page
        .locator('table tbody tr', { hasText: 'Gara Cho Duyet #02' })
        .first()
        .getByRole('button', { name: 'Xem chi tiết' })
        .click();

      // Admin1 approves -> succeeds 200 & syncs admin1Tab2 via BroadcastChannel
      await admin1Page
        .getByRole('dialog', { name: 'Chi tiết hồ sơ xét duyệt' })
        .getByRole('button', { name: 'Phê duyệt hồ sơ' })
        .click();
      const concurrentApprovePromise = admin1Page.waitForResponse((res) =>
        res.url().includes(`/providers/${fixture2Id}/approve`),
      );
      await admin1Page
        .getByRole('dialog', { name: 'Xác nhận phê duyệt hồ sơ' })
        .getByRole('button', { name: 'Xác nhận phê duyệt' })
        .click();
      expect((await concurrentApprovePromise).status()).toBe(200);

      await expect(
        admin1Tab2.locator('table tbody tr', { hasText: 'Gara Cho Duyet #02' }),
      ).toHaveCount(0, { timeout: 15_000 });

      // Admin2 now attempts to reject the SAME provider -> real Backend returns 400 conflict & UI refetches cleanly
      await admin2Page
        .getByRole('dialog', { name: 'Chi tiết hồ sơ xét duyệt' })
        .getByRole('button', { name: 'Từ chối hồ sơ' })
        .click();
      const admin2RejectDialog = admin2Page.getByRole('dialog', {
        name: 'Từ chối hồ sơ thợ sửa xe',
      });
      await admin2RejectDialog.getByLabel(/Lý do từ chối/i).fill('Concurrent reject attempt');
      const concurrentRejectPromise = admin2Page.waitForResponse((res) =>
        res.url().includes(`/providers/${fixture2Id}/reject`),
      );
      await admin2RejectDialog.getByRole('button', { name: 'Xác nhận từ chối' }).click();
      expect((await concurrentRejectPromise).status()).toBe(400);
      await expect(admin2Page.getByText(/không còn ở trạng thái chờ duyệt/i).first()).toBeVisible({
        timeout: 15_000,
      });
      await admin2Page
        .getByRole('dialog', { name: 'Chi tiết hồ sơ xét duyệt' })
        .getByRole('button', { name: 'Đóng', exact: true })
        .click();
      await expect(
        admin2Page.locator('table tbody tr', { hasText: 'Gara Cho Duyet #02' }),
      ).toHaveCount(0, { timeout: 15_000 });

      // Timeout reconciliation on approve for fixture #03 (`Gara Cho Duyet #03`)
      const f3Page = await findPendingUiPageForProvider(adminToken, fixture3Id);
      await admin1Page.goto(`/admin/providers?page=${f3Page}`);

      let approveAttempts = 0;
      await admin1Page.route(`**/api/admin/providers/${fixture3Id}/approve`, async (route) => {
        approveAttempts += 1;
        if (approveAttempts === 1) {
          await route.abort('timedout');
          return;
        }
        await route.continue();
      });

      await admin1Page
        .locator('table tbody tr', { hasText: 'Gara Cho Duyet #03' })
        .first()
        .getByRole('button', { name: 'Xem chi tiết' })
        .click();
      await admin1Page
        .getByRole('dialog', { name: 'Chi tiết hồ sơ xét duyệt' })
        .getByRole('button', { name: 'Phê duyệt hồ sơ' })
        .click();
      await admin1Page
        .getByRole('dialog', { name: 'Xác nhận phê duyệt hồ sơ' })
        .getByRole('button', { name: 'Xác nhận phê duyệt' })
        .click();

      await expect(
        admin1Page
          .getByRole('dialog', { name: 'Chi tiết hồ sơ xét duyệt' })
          .getByText(/quá thời gian chờ hoặc mất kết nối/i),
      ).toBeVisible({ timeout: 15_000 });
      expect(approveAttempts).toBe(1);

      // Manual retry after timeout -> succeeds
      await admin1Page
        .getByRole('dialog', { name: 'Chi tiết hồ sơ xét duyệt' })
        .getByRole('button', { name: 'Phê duyệt hồ sơ' })
        .click();
      await admin1Page
        .getByRole('dialog', { name: 'Xác nhận phê duyệt hồ sơ' })
        .getByRole('button', { name: 'Xác nhận phê duyệt' })
        .click();
      await expect(
        admin1Page.locator('table tbody tr', { hasText: 'Gara Cho Duyet #03' }),
      ).toHaveCount(0, { timeout: 15_000 });

      // Scoped UI empty-state verification (unrouted cleanly right after)
      await admin1Page.route('**/api/admin/providers/pending*', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            content: [],
            number: 0,
            size: 10,
            totalElements: 0,
            totalPages: 0,
            first: true,
            last: true,
          }),
        });
      });
      await admin1Page.goto('/admin/providers');
      await expect(admin1Page.getByText('Hiện không có hồ sơ chờ xét duyệt')).toBeVisible({
        timeout: 15_000,
      });
      await admin1Page.unroute('**/api/admin/providers/pending*');

      // Admin Account, Profile update & Logout + Multi-tab clear + Zero storage leak check
      await admin1Page.goto('/admin/account');
      await expect(admin1Page.getByText('Quản trị viên').first()).toBeVisible();
      await expect(admin1Page.getByText('Xe của tôi')).toHaveCount(0);
      await expect(admin1Page.getByText('Đăng ký làm thợ sửa xe')).toHaveCount(0);
      await expect(admin1Page.getByText(/Sang chế độ Thợ/i)).toHaveCount(0);

      await admin1Page.getByRole('link', { name: /Thông tin cá nhân/i }).click();
      await expect(admin1Page).toHaveURL(/\/admin\/profile$/);
      await admin1Page.getByLabel(/Họ và tên/i).fill('E2E Admin Updated');
      await admin1Page.getByRole('button', { name: 'Lưu thông tin' }).click();
      await expect(admin1Page.getByText('Đã cập nhật thông tin cá nhân')).toBeVisible({
        timeout: 15_000,
      });

      const localDump = await admin1Page.evaluate(() => JSON.stringify(localStorage));
      const sessionDump = await admin1Page.evaluate(() => JSON.stringify(sessionStorage));
      expect(localDump).not.toContain('Bearer');
      expect(localDump).not.toContain('data:image/');
      expect(sessionDump).not.toContain('data:image/');

      await admin1Page.goto('/admin/account');
      await admin1Page
        .getByRole('button', { name: /Đăng xuất/i })
        .first()
        .click();
      await admin1Page
        .getByRole('dialog', { name: 'Đăng xuất tài khoản' })
        .getByRole('button', { name: 'Đăng xuất' })
        .click();
      await expect(admin1Page).toHaveURL(/\/login$/, { timeout: 15_000 });
      await expect(admin1Tab2).toHaveURL(/\/login$/, { timeout: 15_000 });
    } finally {
      await admin1Ctx.close();
      await admin2Ctx.close();
    }
  });
});
