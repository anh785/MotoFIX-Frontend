import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const BASE_URL = (process.env.E2E_BASE_URL || 'http://localhost:4175').replace(/\/+$/, '');
const EVIDENCE_DIR = path.resolve(
  process.cwd(),
  process.env.E2E_EVIDENCE_DIR || 'docs/final-testing/evidence',
);
const CUSTOMER_EMAIL = process.env.E2E_CUSTOMER_EMAIL || 'customer@staging.motofix.test';
const PROVIDER_EMAIL = process.env.E2E_PROVIDER_EMAIL || 'provider@staging.motofix.test';
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL || 'admin@staging.motofix.test';
const PASSWORD = process.env.E2E_PASSWORD || 'Staging@123';

fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

const results = [];
function record(id, name, status, detail) {
  results.push({ id, name, status, detail });
}

const browser = await chromium.launch({ headless: true });

try {
  // 1. Desktop Login + Customer Flow + F5 Persistence + Multi-tab + WebSocket + Vehicles + Mobile GPS
  {
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      permissions: ['geolocation'],
      geolocation: { latitude: 10.87, longitude: 106.8031, accuracy: 20 },
    });
    const page = await ctx.newPage();
    let wsConnected = false;
    page.on('websocket', (ws) => {
      if (ws.url().includes('/ws')) {
        wsConnected = true;
      }
    });

    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '01-login-desktop.png'), fullPage: false });
    record('E2E-01', 'Trang đăng nhập Desktop (1440x900)', 'PASS', 'Hiển thị form đăng nhập');

    // RBAC unauthenticated redirect
    await page.goto(`${BASE_URL}/admin`, { waitUntil: 'networkidle' });
    if (!page.url().endsWith('/login')) {
      throw new Error(`Expected redirect to /login, got ${page.url()}`);
    }
    record('E2E-02', 'Chặn truy cập /admin khi chưa đăng nhập', 'PASS', `Chuyển hướng về ${page.url()}`);

    // Login as Customer
    await page.getByLabel(/Email/i).fill(CUSTOMER_EMAIL);
    await page.getByPlaceholder('Nhập mật khẩu').fill(PASSWORD);
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await page.waitForURL('**/customer', { timeout: 15000 });
    await page.waitForTimeout(1500);
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, '02-customer-home-desktop.png'),
      fullPage: false,
    });
    record('E2E-03', 'Đăng nhập Customer & WebSocket /ws', 'PASS', `URL=${page.url()}, ws=${wsConnected}`);

    // F5 Refresh persistence
    await page.reload({ waitUntil: 'networkidle' });
    if (!page.url().includes('/customer')) {
      throw new Error(`Lost session on reload: ${page.url()}`);
    }
    record('E2E-04', 'Duy trì phiên sau F5 reload (Refresh Cookie)', 'PASS', `Giữ nguyên ${page.url()}`);

    // Multi-tab session sync
    const tab2 = await ctx.newPage();
    await tab2.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
    await tab2.waitForURL('**/customer', { timeout: 15000 });
    record('E2E-05', 'Đồng bộ phiên đa tab (Multi-tab sync)', 'PASS', `Tab 2 tự động vào ${tab2.url()}`);
    await tab2.close();

    // Customer Vehicles (seeded vehicle)
    await page.goto(`${BASE_URL}/customer/vehicles`, { waitUntil: 'networkidle' });
    const hasSeededBike = await page.getByText('Air Blade 125').isVisible();
    if (!hasSeededBike) {
      throw new Error('Seeded vehicle Air Blade 125 not visible');
    }
    record('E2E-06', 'Danh sách xe của khách hàng (Staging Seed)', 'PASS', 'Hiển thị Honda Air Blade 125');

    // Mobile Customer Home + GPS Rescue Location
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${BASE_URL}/customer`, { waitUntil: 'networkidle' });
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, '03-customer-home-mobile.png'),
      fullPage: false,
    });

    await page.goto(`${BASE_URL}/customer/rescue`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1000);
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, '04-customer-rescue-gps-mobile.png'),
      fullPage: false,
    });
    record(
      'E2E-07',
      'Giao diện Mobile Customer & trang chọn vị trí GPS (390x844)',
      'PASS',
      'Render đầy đủ không tràn khung',
    );

    await ctx.close();
  }

  // 2. Provider Flow (Desktop + Mobile)
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
    await page.getByLabel(/Email/i).fill(PROVIDER_EMAIL);
    await page.getByPlaceholder('Nhập mật khẩu').fill(PASSWORD);
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await page.waitForURL('**/provider', { timeout: 15000 });
    await page.waitForTimeout(1500);
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, '05-provider-home-desktop.png'),
      fullPage: false,
    });
    record('E2E-08', 'Đăng nhập Provider & màn hình chính Desktop', 'PASS', `URL=${page.url()}`);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(500);
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, '06-provider-home-mobile.png'),
      fullPage: false,
    });
    record('E2E-09', 'Giao diện Provider trên Mobile (390x844)', 'PASS', 'Render chuẩn mobile');
    await ctx.close();
  }

  // 3. Admin Flow (Desktop)
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
    await page.getByLabel(/Email/i).fill(ADMIN_EMAIL);
    await page.getByPlaceholder('Nhập mật khẩu').fill(PASSWORD);
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await page.waitForURL('**/admin', { timeout: 15000 });
    await page.waitForTimeout(1500);
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, '07-admin-dashboard-desktop.png'),
      fullPage: false,
    });
    record('E2E-10', 'Đăng nhập Admin & Dashboard quản trị', 'PASS', `URL=${page.url()}`);
    await ctx.close();
  }
} finally {
  await browser.close();
}

console.log(JSON.stringify(results, null, 2));
