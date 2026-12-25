import { execFileSync } from 'node:child_process';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

/** 版本用「最後一次改到 App 的時間」；只改文件時不變，才不會叫人更新一樣的東西。 */
const releasedAt = execFileSync('git', ['log', '-1', '--format=%cI', '--', 'src', 'public', 'index.html', 'package-lock.json', 'vite.config.ts', '.env'], { cwd: import.meta.dirname, encoding: 'utf8' }).trim();

export default defineConfig({
  base: './',
  define: { __RELEASED_AT__: JSON.stringify(releasedAt) },
  plugins: [
    react(),
    VitePWA({
      // 先詢問再換版，才不會在記錄到一半時重新整理
      registerType: 'prompt',
      includeAssets: ['icons/apple-touch-icon.png'],
      manifest: {
        name: '人脈地圖',
        short_name: '人脈地圖',
        description: '記錄和同事的往來、交辦與關係',
        lang: 'zh-Hant',
        display: 'standalone',
        start_url: './',
        scope: './',
        theme_color: '#ffffff',
        background_color: '#ffffff',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,png,svg,woff2}'] },
    }),
  ],
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
