// 임시 앱 아이콘을 만든다. 실제 ODO 아이콘이 생기면 public/의 PNG 파일만 바꾸고 이 파일은 지운다.
// 실행: node scripts/make-temp-icons.mjs (Playwright의 Chromium으로 그린다)
import { chromium } from '@playwright/test';

const ICONS = [
  { file: 'public/pwa-192x192.png', size: 192, radius: 0.2, inset: 0 },
  { file: 'public/pwa-512x512.png', size: 512, radius: 0.2, inset: 0 },
  // maskable: 가운데 80% 안에 글자를 두고 바탕은 끝까지 채운다
  { file: 'public/pwa-512x512-maskable.png', size: 512, radius: 0, inset: 0.1 },
  { file: 'public/apple-touch-icon.png', size: 180, radius: 0, inset: 0 },
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const { file, size, radius, inset } of ICONS) {
  await page.setViewportSize({ width: size, height: size });
  const fontSize = Math.round(size * (1 - inset * 2) * 0.34);
  await page.setContent(`
    <body style="margin:0;background:transparent">
      <div style="width:${size}px;height:${size}px;background:#F5144E;border-radius:${size * radius}px;
        display:flex;align-items:center;justify-content:center;
        font-family:-apple-system,system-ui,sans-serif;font-weight:800;font-size:${fontSize}px;
        letter-spacing:-0.02em;color:#000">ODO</div>
    </body>`);
  await page.screenshot({ path: file, omitBackground: true });
}
await browser.close();
