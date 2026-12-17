#!/usr/bin/env node
/*
 * Rastert tools/icon.svg zu den PWA-Icons in icons/ (Chromium via Playwright,
 * da ImageMagick ohne librsvg kein SVG rendert).
 * Start: node tools/build_icons.js
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const svg = fs.readFileSync(path.join(__dirname, 'icon.svg'), 'utf8');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const targets = [
    ['icons/icon-192.png', 192],
    ['icons/icon-512.png', 512],
    ['icons/icon-512-maskable.png', 512],
    ['icons/apple-touch-icon.png', 180]
  ];
  for (const [out, size] of targets) {
    await page.setViewportSize({ width: size, height: size });
    const html = `<!doctype html><html><head><meta charset=utf8><style>html,body{margin:0;padding:0}svg{display:block;width:${size}px;height:${size}px}</style></head><body>${svg}</body></html>`;
    await page.setContent(html, { waitUntil: 'networkidle' });
    await page.screenshot({ path: path.join(__dirname, '..', out), clip: { x: 0, y: 0, width: size, height: size } });
    console.log('wrote', out, size);
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
