import { defineConfig, devices } from '@playwright/test'

const env = {
  ADMIN_PASSWORD: 'e2e-password',
  SESSION_SECRET: 'e2e-only-secret-that-is-long-enough-0000',
  DATABASE_URL: 'file:./test-results/e2e.db',
}

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results/runs',
  use: { baseURL: 'http://localhost:3199' },
  projects: [
    { name: 'computer', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'npm run db:setup && npm run build && npx next start --port 3199',
    url: 'http://localhost:3199/admin/login',
    env,
    timeout: 120_000,
  },
})
