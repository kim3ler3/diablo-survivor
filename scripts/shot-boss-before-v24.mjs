// v2.5 작업 전(v2.4.0 baseline) 보스 화면 스크린샷 — 수정 전후 비교용
// 60초 보스를 살려 둔 채 120초에 도달했을 때 보스가 중복 등장하는 문제를 그대로 기록한다.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = process.env.DS_ROOT || '/workspace/tmp/ds-v240/dist';
const OUT = '/workspace/browser/diablo-survivor-v25-boss-before';
const PORT = 5363;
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

const start = (bossId) =>
  js((bid) => {
    const ds = window.__ds;
    ds.ui.playHero('sorceress', 'forest', 'easy');
    const g = ds.game;
    g.debug.god();
    g.hooks.onLevelUp = () => {};
    g.player.xpNext = 1e9;
    if (bid) {
      g.debug.spawnBoss(bid);
      g.boss.hp = g.boss.maxHp = 1e9;
      g.boss.spawnT = 0;
      g.boss.x = g.player.x + 220;
      g.boss.y = g.player.y - 150;
    }
  }, bossId);

// 1) 60초 보스 + HUD 체력바 (기존)
await start('andariel');
await sleep(600);
await shot('v24-boss-hud');

// 2) 60초 보스를 살려 둔 채 120초 도달 — 기존 버전은 두 번째 보스가 그대로 중복 등장
await start(null);
await js(() => {
  const g = window.__ds.game;
  g.debug.step(60.4);
  g.boss.hp = g.boss.maxHp = 1e9;
  g.boss.x = g.player.x + 220;
  g.boss.y = g.player.y - 150;
  g.debug.step(60.2);
  const b2 = g.enemies.filter((e) => e.boss && !e.dead);
  if (b2[1]) {
    b2[1].x = g.player.x - 240;
    b2[1].y = g.player.y - 60;
  }
});
await sleep(500);
const dup = await js(() => ({
  bosses: window.__ds.game.enemies.filter((e) => e.boss && !e.dead).map((e) => e.def.id),
  bossRef: window.__ds.game.boss && window.__ds.game.boss.def.id,
}));
console.log('baseline 중복 상태', JSON.stringify(dup));
await shot('v24-duplicate-bosses-at-120s');

// 3) 기존 보스 특수공격(독 장판) 순간
await start('andariel');
await sleep(5200);
await shot('v24-boss-special-attack');

await browser.close();
server.close();
console.log('done', JSON.stringify(dup));
