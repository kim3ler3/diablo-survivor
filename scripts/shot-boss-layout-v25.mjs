// v2.5 — PC(1280×800)·태블릿(768×700)에서 보스 HUD 겹침 확인 + 스크린샷
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = '/workspace/drafts/diablo-survivor/dist';
const OUT = '/workspace/browser/diablo-survivor-v25-boss-verify';
const PORT = 5365;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
  const file = path.join(ROOT, url === '/' ? 'index.html' : url);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end('nf');
  const buf = fs.readFileSync(file);
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'content-length': buf.length });
  res.end(buf);
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio'],
  headless: 'shell',
  defaultViewport: { width: 1280, height: 800, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
});
const page = await browser.newPage();
await page.setCacheEnabled(false);
const js = (fn, ...a) => page.evaluate(fn, ...a);
const results = [];
const rects = () =>
  js(() => {
    const q = (s) => {
      const el = document.querySelector(s);
      if (!el || el.classList.contains('hidden')) return null;
      const r = el.getBoundingClientRect();
      return { s, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
    };
    return ['#hud-boss', '#hud-boss-next', '.hud-bottom', '#hud-slots', '#hud-top', '#hud-hp', '.hud-zoom'].map(q).filter(Boolean);
  });
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

for (const [w, h, tag] of [[1280, 800, 'pc'], [768, 700, 'tablet'], [390, 844, 'mobile']]) {
  await page.setViewport({ width: w, height: h, deviceScaleFactor: tag === 'mobile' ? 2 : 1, isMobile: tag === 'mobile', hasTouch: tag === 'mobile' });
  await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => document.body.dataset.ready === '1');
  await sleep(250);
  await js(() => localStorage.clear());
  await js(() => {
    const ds = window.__ds;
    ds.ui.playHero('sorceress', 'forest', 'easy');
    const g = ds.game;
    g.debug.god();
    g.hooks.onLevelUp = () => {};
    g.player.xpNext = 1e9;
    g.debug.step(60.4);
    g.boss.hp = g.boss.maxHp = 1e9;
    g.boss.spawnT = 0;
    g.boss.x = g.player.x + 240;
    g.boss.y = g.player.y - 150;
    g.boss.hp = g.boss.maxHp * 0.62;
    g.time = 119.7;
    g.bossIndex = 1;
    g.debug.step(0.2);
  });
  await sleep(700);
  const list = await rects();
  const bad = [];
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (overlap(list[i], list[j])) bad.push(`${list[i].s}×${list[j].s}`);
  results.push({ size: `${w}×${h}`, rects: list, overlaps: bad });
  const p = `${OUT}/layout-${tag}-${w}x${h}.png`;
  await page.screenshot({ path: p });
  console.log('SHOT', p, JSON.stringify(list), 'overlaps:', bad.join(',') || 'none');
}
console.log(JSON.stringify(results, null, 1));
const anyOverlap = results.some((r) => r.overlaps.length);
console.log(anyOverlap ? 'LAYOUT FAIL' : 'LAYOUT PASS');
await browser.close();
server.close();
