import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  reporter: [['line']],
  use: { baseURL: 'http://localhost:4173', locale: 'zh-TW', timezoneId: 'Asia/Taipei' },
  projects: [{ name: 'phone', use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } }],
  webServer: [
    {
      command: 'npx vite build --outDir dist-e2e --logLevel error && npx vite preview --outDir dist-e2e --port 4173 --strictPort',
      env: { VITE_GOOGLE_CLIENT_ID: 'test-client' },
      url: 'http://localhost:4173',
      reuseExistingServer: false,
    },
    // 讓 photos.spec.ts 能直接匯入原始模組
    { command: 'npx vite --port 4174 --strictPort --logLevel error', url: 'http://localhost:4174', reuseExistingServer: false },
  ],
});
