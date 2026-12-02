import { defineConfig } from '@playwright/test';
import { OIDC_CLIENT_ID, OIDC_ISSUER } from './oidc';

const SERVER_PORT = '8100';
const CLIENT_PORT = 5273;

export default defineConfig({
  testDir: '.',
  timeout: 60_000,
  fullyParallel: true,
  workers: process.env.E2E_WORKERS ? Number(process.env.E2E_WORKERS) : 6,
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
      command: 'bun ./oidc-provider.ts',
      cwd: '.',
      url: `${OIDC_ISSUER}/.well-known/openid-configuration`,
      reuseExistingServer: false,
    },
    {
      command: 'rm -rf .storage-e2e && bun ./src/index.ts',
      cwd: '../packages/server',
      env: {
        STORAGE_ROOT: './.storage-e2e',
        PORT: SERVER_PORT,
        NODE_ENV: 'development',
        SIGNUP_ENABLED: 'true',
        PUBLIC_URL: `http://localhost:${CLIENT_PORT}`,
        OIDC_ISSUER,
        OIDC_CLIENT_ID,
        OIDC_CLIENT_SECRET: 'e2e-secret',
        OIDC_NAME: 'E2E sign-on',
        // Only the stand-in provider, whatever a local .env configures.
        GOOGLE_CLIENT_ID: '',
        GITHUB_CLIENT_ID: '',
        MICROSOFT_CLIENT_ID: '',
      },
      url: `http://localhost:${SERVER_PORT}/api/setup`,
      reuseExistingServer: false,
    },
    {
      command: `bunx --bun vite build --mode development --outDir dist-e2e --emptyOutDir && bunx --bun vite preview --outDir dist-e2e --port ${CLIENT_PORT} --strictPort`,
      cwd: '../packages/client',
      env: { SERVER_PORT, NODE_ENV: 'development' },
      url: `http://localhost:${CLIENT_PORT}`,
      reuseExistingServer: false,
    },
  ],
});
