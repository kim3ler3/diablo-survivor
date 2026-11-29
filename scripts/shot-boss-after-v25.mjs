// v2.5 작업 후 스크린샷 — baseline(v2.4.0)과 같은 조건의 화면을 기록해 전후 비교한다.
// 60초 보스를 살려 둔 채 120초에 도달: 2.4.0은 보스 2마리 동시, 2.5.0은 한 마리 + 다음 보스 대기.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = process.env.DS_ROOT || '/workspace/drafts/diablo-survivor/dist';
const OUT = '/workspace/browser/diablo-survivor-v25-boss-after';
const PORT = 5364;
fs.mkdirSync(OUT, { recursive: true });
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
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
});
const page = await browser.newPage();
await page.setCacheEnabled(false);
const js = (fn, ...a) => page.evaluate(fn, ...a);
let n = 0;
const shot = async (name) => {
  const p = `${OUT}/${String(++n).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: p });
  console.log('SHOT', p);
};
await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0', timeout: 45000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
await js(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle0' });
await page.waitForFunction(() => document.body.dataset.ready === '1');
await sleep(300);
console.log('version', await js(() => window.__ds.version));

const start = () =>
  js(() => {
    const ds = window.__ds;
    ds.ui.playHero('sorceress', 'forest', 'easy');
    const g = ds.game;
    g.debug.god();
    g.hooks.onLevelUp = () => {};
    g.player.xpNext = 1e9;
  });

// 1) 60초 보스 + HUD 체력바 (v2.5: 지연 트레일 · 빈틈 표시)
await start();
await js(() => {
  const g = window.__ds.game;
  g.debug.step(60.4);
  g.boss.hp = g.boss.maxHp = 1e9;
  g.boss.spawnT = 0;
  g.boss.x = g.player.x + 220;
  g.boss.y = g.player.y - 150;
  g.boss.hp = g.boss.maxHp * 0.62;
});
await sleep(500);
await shot('v25-boss-hud-trail');

// 2) 60초 보스를 살려 둔 채 120초 도달 — v2.5는 한 마리 유지 + 다음 보스 대기
await start();
const q = await js(() => {
  const g = window.__ds.game;
  g.debug.step(60.4);
  g.boss.hp = g.boss.maxHp = 1e9;
  g.boss.x = g.player.x + 220;
  g.boss.y = g.player.y - 150;
  g.debug.step(60.2);
  return {
    bosses: g.enemies.filter((e) => e.boss && !e.dead).map((e) => e.def.id),
    queue: g.bossQueueInfo(),
    status: g.bossStatus,
  };
});
console.log('v2.5 상태', JSON.stringify(q));
await sleep(500);
await shot('v25-queue-at-120s');

// 3) 다음 보스 대기 안내(HUD)가 사라지고 대기 보스가 등장하는 순간
await js(() => {
  const g = window.__ds.game;
  g.debug.killBoss();
});
await sleep(300);
await shot('v25-next-boss-notice');
await js(() => window.__ds.game.debug.step(3.2));
await sleep(400);
await shot('v25-next-boss-arrival');

await browser.close();
server.close();
console.log('done', JSON.stringify(q));
