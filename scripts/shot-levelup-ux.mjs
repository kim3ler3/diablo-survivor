// DARK SURVIVORS — PROJECT 5 PHASE C · 화면 증빙 캡처 (레벨업 방식 3종)
//  · 로비 설정(설정 모드 카드) — 레벨업 방식 블록
//  · 인게임 일시정지 — 같은 블록(전투 중 전환)
//  · 간편 성장 레벨업 창 — "한 장이 2단계" 안내와 Lv.x → Lv.y
//  · 자동 성장 전투 — 선택창 없이 전투 피드만
// 사용: node scripts/shot-levelup-ux.mjs [--root dist-debug]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i >= 0 ? process.argv[i + 1] : d;
};
const ROOT = path.resolve(arg('root', '/workspace/drafts/diablo-survivor/dist-debug'));
const OUT = '/workspace/reports/diablo-survivor-project5-levelup/shots';
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(arg('port', 5581));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
  const f = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return res.writeHead(404).end('x');
  const b = fs.readFileSync(f);
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
  res.end(b);
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--mute-audio', '--disable-gpu', '--font-render-hinting=none', `--user-data-dir=/workspace/.tmp/chrome-shot-p5lv-${process.pid}`],
  headless: 'shell',
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
});
const page = await browser.newPage();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const js = (fn, ...a) => page.evaluate(fn, ...a);
const shot = async (name) => {
  await page.screenshot({ path: path.join(OUT, name + '.png') });
  console.log('SHOT', path.join(OUT, name + '.png'));
};
await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0', timeout: 60000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 60000 });
await sleep(600);

// 1) 로비 설정 — 레벨업 방식 블록
await js(() => document.querySelector('#btn-settings').click());
await sleep(900);
await shot('01-lobby-settings-level-mode');
await js(() => document.querySelector('#btn-resume').click());
await sleep(400);

// 2) 인게임 일시정지 — 같은 블록(전투 중)
await js(() => {
  window.__ds.ui.setLevelMode('manual');
  window.__ds.ui.setDifficulty('normal');
  window.__ds.ui.selectHero('barbarian');
  window.__ds.ui.startGame('forest');
  window.__ds.game.debug.god();
});
await sleep(1400);
await js(() => document.querySelector('#btn-pause').click());
await sleep(900);
await shot('02-ingame-pause-level-mode');
await js(() => document.querySelector('#btn-resume').click());
await sleep(300);

// 3) 간편 성장 레벨업 창
await js(() => {
  window.__ds.ui.setLevelMode('growth');
  window.__ds.game.debug.maxWeapon('whirlwind');
  window.__ds.game.debug.addXp(400);
});
await sleep(700);
await shot('03-growth-levelup-window');
await js(() => {
  document.querySelectorAll('#card-list .pick-card')[0]?.click();
});
await sleep(300);

// 4) 자동 성장 — 선택창 없이 피드만
await js(() => {
  window.__ds.ui.setLevelMode('auto');
  window.__ds.game.debug.addXp(900);
  window.__ds.game.spawnPickup('chest', window.__ds.game.player.x, window.__ds.game.player.y);
});
await sleep(1200);
await shot('04-auto-mode-feed');

await browser.close();
server.close();
