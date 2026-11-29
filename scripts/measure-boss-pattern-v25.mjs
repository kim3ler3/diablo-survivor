// v2.5 보스 패턴(탄막·파동) 추가가 프레임 비용에 주는 영향 측정 — 참고용
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = '/workspace/drafts/diablo-survivor/dist';
const PORT = 5366;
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
const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--mute-audio'],
  headless: 'shell',
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
});
const page = await browser.newPage();
await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0' });
await page.waitForFunction(() => document.body.dataset.ready === '1');
const out = await page.evaluate(() => {
  const ds = window.__ds;
  ds.ui.playHero('sorceress', 'forest', 'easy');
  const g = ds.game;
  g.debug.god();
  g.hooks.onLevelUp = () => {};
  g.player.xpNext = 1e9;
  g.debug.step(90);
  const measure = (label, frames = 600) => {
    g.phase = 'playing';
    const t0 = performance.now();
    for (let i = 0; i < frames; i++) g.update(1 / 60);
    return { label, msPerUpdate: +((performance.now() - t0) / frames).toFixed(3), enemies: g.enemies.length, bullets: g.eBullets.length, rings: g.bossRings.length, texts: g.texts.length };
  };
  const base = measure('일반 전투(보스 없음)');
  g.debug.spawnBoss('diablo');
  g.boss.hp = g.boss.maxHp = 1e9;
  g.boss.spawnT = 0;
  g.boss.x = g.player.x + 200;
  g.boss.y = g.player.y - 100;
  const withBoss = measure('보스 전투(패턴 가동)');
  const withBullets = measure('탄막 최대치 주입');
  for (let i = 0; i < 240; i++) g.fireEnemyBullet({ x: g.boss.x, y: g.boss.y, angle: (i / 240) * Math.PI * 2, speed: 200, dmg: 5, ownerId: g.boss.id });
  const dense = measure('탄환 240발 동시');
  return [base, withBoss, withBullets, dense];
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
server.close();
