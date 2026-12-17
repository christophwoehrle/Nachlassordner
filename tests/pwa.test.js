/*
 * PWA-Test (echter Chromium über Playwright).
 * Serviert das Repo über http und prüft: Manifest verlinkt & gültig,
 * Service-Worker registriert/aktiv, App-Shell im Cache, Start OFFLINE möglich.
 *
 * Start: node tests/pwa.test.js
 * Benötigt Playwright + Chromium (in der Entwicklungsumgebung vorhanden; nicht Teil
 * von `npm test`, weil es einen Browser startet). Fehlt Playwright, wird übersprungen.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

let chromium;
try { ({ chromium } = require('playwright')); }
catch (e) { console.log('Playwright nicht verfügbar – PWA-Test übersprungen.'); process.exit(0); }

const ROOT = path.join(__dirname, '..');
const TYPES = { '.html':'text/html', '.js':'text/javascript', '.webmanifest':'application/manifest+json',
  '.png':'image/png', '.json':'application/json', '.css':'text/css' };

function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const file = path.join(ROOT, p);
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

(async () => {
  const srv = await serve();
  const port = srv.address().port;
  const base = `http://127.0.0.1:${port}/index.html`;
  let p = 0, f = 0; const ok = (n, c) => { c ? (p++, console.log('  ✓ ' + n)) : (f++, console.log('  ✗ ' + n)); };

  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  console.log('\n── PWA (Chromium): Manifest · Service-Worker · Offline ──');

  await page.goto(base, { waitUntil: 'load' });
  ok('Seite lädt (Titel gesetzt)', (await page.title()).length > 0);
  ok('Manifest verlinkt', await page.locator('link[rel=manifest]').count() === 1);
  ok('apple-touch-icon verlinkt', await page.locator('link[rel="apple-touch-icon"]').count() === 1);
  ok('theme-color = #276E75', (await page.locator('meta[name=theme-color]').getAttribute('content')) === '#276E75');
  ok('apple-mobile-web-app-capable=yes', (await page.locator('meta[name="apple-mobile-web-app-capable"]').getAttribute('content')) === 'yes');

  const man = await (await ctx.request.get(`http://127.0.0.1:${port}/manifest.webmanifest`)).json();
  ok('Manifest display=standalone', man.display === 'standalone');
  ok('Manifest start_url + scope gesetzt', !!man.start_url && !!man.scope);
  ok('Manifest hat 4 Icons inkl. maskable',
     Array.isArray(man.icons) && man.icons.length === 4 && man.icons.some(i => (i.purpose || '').includes('maskable')));

  await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.ready.then(() => true), null, { timeout: 10000 });
  ok('Service-Worker aktiv', await page.evaluate(async () => !!(await navigator.serviceWorker.ready).active));
  await page.waitForFunction(() => caches.keys().then(k => k.includes('notfallordner-v1')), null, { timeout: 10000 }).catch(() => {});
  ok('Cache „notfallordner-v1" angelegt', (await page.evaluate(() => caches.keys())).includes('notfallordner-v1'));
  ok('index.html im Cache', await page.evaluate(async () => !!(await (await caches.open('notfallordner-v1')).match('./index.html'))));

  // Offline-Start
  await ctx.setOffline(true);
  const page2 = await ctx.newPage();
  const resp = await page2.goto(base, { waitUntil: 'load' }).catch(() => null);
  ok('Offline-Aufruf vom Service-Worker bedient', !!resp);
  ok('Offline: App-Shell gerendert (#gate)', await page2.locator('#gate').count() === 1);
  await ctx.setOffline(false);

  console.log(`\nErgebnis: ${p} bestanden, ${f} fehlgeschlagen`);
  await browser.close();
  srv.close();
  process.exit(f > 0 ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
