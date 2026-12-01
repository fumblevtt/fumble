import { defineConfig } from '@playwright/test';

const SERVER_PORT = '8100';
const CLIENT_PORT = 5273;

export default defineConfig({
  testDir: '.',
  timeout: 60_000,
  workers: 1,
  forbidOnly: true,
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  use: {
    baseURL: `http://localhost:${CLIENT_PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    viewport: { width: 1400, height: 900 },
    browserName: 'chromium',
  },
  webServer: [
    {
      command: 'rm -rf .storage-e2e && bun ./src/index.ts',
      cwd: '../packages/server',
      env: {
        STORAGE_ROOT: './.storage-e2e',
        PORT: SERVER_PORT,
        NODE_ENV: 'development',
        SIGNUP_ENABLED: 'true',
      },
      url: `http://localhost:${SERVER_PORT}/api/setup`,
      reuseExistingServer: false,
    },
    {
      command: `bunx --bun vite --port ${CLIENT_PORT} --strictPort`,
      cwd: '../packages/client',
      env: { SERVER_PORT },
      url: `http://localhost:${CLIENT_PORT}`,
      reuseExistingServer: false,
    },
  ],
});
