import { defineConfig, devices } from '@playwright/test';
import dotenv from 'dotenv';

// Demo credentials come from .env (never committed); specs read them via process.env.
dotenv.config({ quiet: true });

// E2E_BASE_URL points the tests at another running frontend (default: the dev server).
const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:5173';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: { baseURL, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run dev',
    url: baseURL,
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
