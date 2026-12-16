import dotenv from 'dotenv';
import { defineConfig } from '@playwright/test';

dotenv.config({ path: '.env.test' });
dotenv.config();

const E2E_PORT = Number(process.env.E2E_PORT || 4173);
const BASE_URL = `http://127.0.0.1:${E2E_PORT}`;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 30000,
  expect: {
    timeout: 10000
  },
  reporter: 'list',
  use: {
    baseURL: BASE_URL,
    headless: true,
    launchOptions: {
      args: ['--proxy-bypass-list=127.0.0.1,localhost']
    },
    trace: 'on-first-retry'
  },
  webServer: {
    command: 'node server.js',
    port: E2E_PORT,
    reuseExistingServer: false,
    timeout: 30000,
    env: {
      ...process.env,
      PORT: String(E2E_PORT),
      NODE_ENV: 'test',
      DB_NAME: process.env.DB_NAME || 'deuna_test_db',
      IP_ADDRESS: process.env.IP_ADDRESS || '127.0.0.1',
      ALLOWED_ORIGINS: `${BASE_URL},http://localhost:${E2E_PORT}`,
      ENABLE_RATE_LIMIT: 'false'
    }
  }
});
