// PROJECT 4 PHASE B — 홈/전장 화면 세로 예산 측정(진단용)
//   사용: node scripts/measure-p4b-homefit.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = process.env.DS_ROOT || '/workspace/drafts/diablo-survivor/dist-debug';
const PORT = Number(process.env.DS_PORT || 5479);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = http.createServer((q, s) => {
  const u = decodeURIComponent((q.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
  const f = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return s.writeHead(404).end('x');
  s.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }).end(fs.readFileSync(f));
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--font-render-hinting=none', '--mute-audio'],
  headless: 'shell',
});
const page = await browser.newPage();
const out = [];
for (const vp of [
  { w: 844, h: 390, m: true },
  { w: 360, h: 640, m: true },
  { w: 390, h: 844, m: true },
  { w: 1280, h: 800, m: false },
]) {
  await page.setViewport({ width: vp.w, height: vp.h, deviceScaleFactor: 1, isMobile: vp.m, hasTouch: true });
  await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => document.body.dataset.ready === '1');
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForFunction(() => document.body.dataset.ready === '1');
  await page.evaluate(() => window.__ds.ui.signup('auditb', 'test1234'));
  await new Promise((r) => setTimeout(r, 500));
  await page.evaluate(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch {} }));
  const m = await page.evaluate(() => {
    const w = document.querySelector('.home-wrap');
    const sel = ['#account-bar', '.home-head', '.hero-list', '.hero-detail', '.home-arsenal', '.diff-select', '.home-steps', '.home-foot', '#btn-start', '.home-rec-row'];
    const blocks = {};
    for (const s of sel) {
      const e = document.querySelector(s);
      if (e && !e.closest('.hidden')) {
        const r = e.getBoundingClientRect();
        const cs = getComputedStyle(e);
        blocks[s] = { top: Math.round(r.top), h: Math.round(r.height), display: cs.display };
      }
    }
    const right=document.querySelector('.acct-right');
    return { scroll: [w.scrollHeight, w.clientHeight], gap: getComputedStyle(w).gap, pad: getComputedStyle(w).padding, acctRight: right?{sl:right.scrollLeft, sw:right.scrollWidth, cw:right.clientWidth}:null, blocks };
  });
  out.push({ vp: `${vp.w}×${vp.h}`, ...m });
  console.log(`${vp.w}×${vp.h}`, JSON.stringify(m));
}
await browser.close();
server.close();
