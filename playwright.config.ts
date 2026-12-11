import { defineConfig, devices } from '@playwright/test';

const isCI = Boolean(process.env.CI);
const baseURL = process.env.E2E_BASE_URL || (isCI ? 'http://127.0.0.1:4173' : 'http://localhost:5173');

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  timeout: 45_000,
  expect: {
    timeout: 15_000,
  },
  use: {
    baseURL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  ...(process.env.E2E_BASE_URL
    ? {}
    : {
        webServer: {
          command: isCI
            ? 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort'
            : 'npm run dev',
          url: isCI ? 'http://127.0.0.1:4173' : 'http://localhost:5173',
          reuseExistingServer: !isCI,
          timeout: 30_000,
        },
      }),
});
