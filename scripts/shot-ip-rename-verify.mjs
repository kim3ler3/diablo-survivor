// v3.2.0 IP 표시명 교체 — 화면 표시 확인용 캡처(디버그 빌드)
//   보스 HUD 이름(라스/벨로그/카르가스), 레벨업 카드 무기 이름, 도감 무기/초월 이름
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = '/workspace/drafts/diablo-survivor/dist-debug';
const OUT = process.argv[2] || '/workspace/reports/diablo-survivor-ip-rename';
fs.mkdirSync(OUT, { recursive: true });
const PORT = 5471;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
  const file = path.join(ROOT, url === '/' ? 'index.html' : url);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end('not found');
  const buf = fs.readFileSync(file);
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'content-length': buf.length });
  res.end(buf);
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', `--user-data-dir=/workspace/.tmp/chrome-profile-iprename-${process.pid}`],
  headless: 'shell',
});
const errors = [];
const page = await browser.newPage();
await page.setCacheEnabled(false);
await page.setViewport({ width: 1280, height: 800 });
page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('[console] ' + m.text()); });
await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'networkidle0', timeout: 120000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 120000 });
await sleep(500);
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle0', timeout: 120000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 120000 });
await sleep(600);

// 1) 도감 — 로그인(도감은 계정 기록) 후 활성 18종 + 초월 18종을 한 판 기록으로 채운다
const acct = await page.evaluate(() => window.__ds.ui.signup('renamecheck', '1234'));
await sleep(400);
console.log('signup', JSON.stringify(acct));
const seed = await page.evaluate(() => {
  const ds = window.__ds;
  const weapons = ds.content.summary().weapons.filter((w) => w.active).map((w, i) => ({ id: w.id, lv: 5, evo: i % 2 === 0 }));
  const passives = { attackPower: 3, attackSpeed: 2, moveSpeed: 2, magnet: 2, vitality: 2, projectiles: 3 };
  const r = ds.account.settleRun({ runId: 'ip-seed', stage: 'forest', difficulty: 'easy', pct: 100, victory: true, kills: 500, level: 20, time: 200, hero: 'amazon', weapons, passives });
  return { weapons: weapons.length, ok: !!r, codex: ds.accountState().codex ? Object.keys(ds.accountState().codex.weapons || {}).length : -1 };
});
console.log('seed', JSON.stringify(seed));
await page.evaluate(() => window.__ds.ui.toHome());
await sleep(300);
await page.evaluate(() => document.querySelector('#btn-codex').click());
await sleep(500);
await page.screenshot({ path: path.join(OUT, '40-codex-weapons.png') });
await page.evaluate(() => document.querySelector('#codex-tabs .codex-tab[data-tab="evolutions"]').click());
await sleep(500);
await page.screenshot({ path: path.join(OUT, '41-codex-evolutions.png') });
await page.evaluate(() => document.querySelector('#btn-codex-close').click());
await sleep(300);

// 2) 레벨업 카드 — 무기/초월 표시명
const cardInfo = await page.evaluate(() => {
  const ds = window.__ds;
  ds.ui.playHero('sorceress', 'forest', 'easy');
  const g = ds.game;
  g.spawnTimer = 1e9; g.eliteTimer = 1e9; g.bossQueue.length = 0;
  g.debug.god();
  g.enemies.length = 0;
  // 레벨업 트리거: 경험치를 크게 주고 한 스텝 진행
  g.player.xpNext = 0; g.player.xp = 0;
  g.player.gainXp ? g.player.gainXp(500) : (g.player.xp = 1e9);
  g.hooks.onLevelUp && g.hooks.onLevelUp();
  const cards = [...document.querySelectorAll('#card-list .pick-card')].map((el) => ({ title: el.querySelector('.pick-title')?.textContent, sub: el.querySelector('.pick-sub')?.textContent }));
  return { open: !document.querySelector('#modal-levelup').classList.contains('hidden'), cards };
});
console.log('cards', JSON.stringify(cardInfo));
await sleep(400);
await page.screenshot({ path: path.join(OUT, '42-levelup-cards.png') });

// 3) 보스 HUD — 라스 / 벨로그 / 카르가스
for (const [bossId, file] of [['andariel', '43-boss-andariel-hud.png'], ['duriel', '44-boss-duriel-hud.png'], ['diablo', '45-boss-diablo-hud.png']]) {
  const info = await page.evaluate((id) => {
    const ds = window.__ds;
    if (document.querySelector('#modal-levelup') && !document.querySelector('#modal-levelup').classList.contains('hidden')) {
      document.querySelector('#modal-levelup .pick-card')?.click();
    }
    const g = ds.game;
    g.hooks.onLevelUp = () => {};
    g.enemies.length = 0; g.bossQueue.length = 0;
    const b = g.spawnBoss(id, { index: 0 });
    b.spawnT = 0;
    g.boss = b;
    g.bossAlert = { t: 0.02, life: 1.8, name: b.def.name, title: b.def.title };
    ds.ui.syncHud();
    return { name: document.querySelector('#hud-boss-name')?.textContent, hidden: document.querySelector('#hud-boss')?.classList.contains('hidden') };
  }, bossId);
  console.log('boss', bossId, JSON.stringify(info));
  await sleep(500);
  await page.screenshot({ path: path.join(OUT, file) });
}

console.log('errors', errors.length, errors.slice(0, 5));
await browser.close();
server.close();
