import { defineConfig } from '@playwright/test';

// 測試資料和瀏覽器使用同一個時區
process.env.TZ = 'Asia/Taipei';

export default defineConfig({
  workers: 3,
  testDir: 'e2e',
  fullyParallel: true,
  reporter: [['line']],
  use: { actionTimeout: 8000, baseURL: 'http://localhost:4173', locale: 'zh-TW', timezoneId: 'Asia/Taipei' },
  projects: [
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } }, testMatch: ['**/person.spec.ts', '**/map.spec.ts', '**/talk.spec.ts'] },
  ],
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
