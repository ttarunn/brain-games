import { defineConfig, devices } from '@playwright/test';

// End-to-end checks against the production build (npm run build first).
// Runs on a 360 x 800 touch phone profile, the design's baseline device.
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  reporter: [['list']],
  use: {
    // Tests control the network with page.route(), which a service worker
    // would bypass. tests/e2e/offline.spec.ts turns it back on.
    serviceWorkers: 'block',
    baseURL: 'http://localhost:4321',
    ...devices['Pixel 5'],
    viewport: { width: 360, height: 800 },
  },
  projects: [{ name: 'mobile-chromium', use: { browserName: 'chromium' } }],
  webServer: {
    command: 'npx astro preview --port 4321',
    url: 'http://localhost:4321/',
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
