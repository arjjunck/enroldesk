import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';

const apiDir = path.join(__dirname, '..', 'api');

// Browser e2e tier: drives the real Next.js app against a real API. Playwright
// boots both servers (reusing them locally if already running). Each test keys
// off a unique applicant name, so it never depends on or collides with existing
// data.
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'npm run build && node dist/main.js',
      cwd: apiDir,
      url: 'http://localhost:4000/health',
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      stdout: 'pipe',
      stderr: 'pipe',
    },
    {
      command: 'npm run dev',
      url: 'http://localhost:3000',
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
  ],
});
