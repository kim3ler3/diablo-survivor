// PROJECT 4 PHASE B — 모달 지오메트리 진단(1회성)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';
const ROOT = '/workspace/drafts/diablo-survivor/dist-debug';
const PORT = 5477;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
  const f = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return res.writeHead(404).end('x');
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }).end(fs.readFileSync(f));
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const browser = await puppeteer.launch({ executablePath: '/workspace/.tmp/chromium', env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') }, args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--mute-audio', '--font-render-hinting=none', '--disable-gpu'], headless: 'shell' });
const page = await browser.newPage();
await page.setViewport({ width: 844, height: 390, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0' });
await page.waitForFunction(() => document.body.dataset.ready === '1');
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle0' });
await page.waitForFunction(() => document.body.dataset.ready === '1');
await page.evaluate(() => window.__ds.ui.signup('auditb', 'test1234'));
await new Promise((r) => setTimeout(r, 600));
await page.evaluate(() => document.querySelector('#btn-shop').click());
await new Promise((r) => setTimeout(r, 900));
await page.evaluate(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch {} }));
await new Promise((r) => setTimeout(r, 120));
const m = await page.evaluate(() => {
  const modal = document.querySelector('#modal-shop');
  const card = modal.querySelector('.modal-card');
  const cs = getComputedStyle(card);
  const ms = getComputedStyle(modal);
  const r = card.getBoundingClientRect();
  const mr = modal.getBoundingClientRect();
  return {
    vh: innerHeight,
    dvh: window.visualViewport?.height,
    modal: { t: mr.top, b: mr.bottom, h: mr.height, pad: ms.padding, align: ms.alignItems, display: ms.display, overflow: ms.overflow },
    card: { t: r.top, b: r.bottom, h: r.height, ch: card.clientHeight, sh: card.scrollHeight, maxH: cs.maxHeight, pad: cs.padding, margin: cs.margin, transform: cs.transform, boxSizing: cs.boxSizing, display: cs.display, flex: cs.flex },
    bodyOverflow: getComputedStyle(document.body).overflow,
    htmlH: document.documentElement.clientHeight,
  };
});
console.log(JSON.stringify(m, null, 2));
await browser.close();
server.close();
