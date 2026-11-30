// v2.8.5 PHASE D — 로컬 dist 스크린샷(홈 · 전투). 라이브 배포 없이 빌드 결과만 촬영한다.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = '/workspace/drafts/diablo-survivor/dist';
const OUT = '/workspace/reports/diablo-survivor-v285';
fs.mkdirSync(OUT, { recursive: true });
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
  const file = path.join(ROOT, url === '/' ? 'index.html' : url);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end('not found');
  const buf = fs.readFileSync(file);
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'content-length': buf.length });
  res.end(buf);
});
await new Promise((r) => server.listen(5397, '127.0.0.1', r));
const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', `--user-data-dir=/workspace/.tmp/chrome-profile-v285-shot-${process.pid}`],
  headless: 'shell',
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function page(vp) {
  const p = await browser.newPage();
  await p.setViewport(vp);
  await p.goto('http://127.0.0.1:5397/diablo-survivor/', { waitUntil: 'networkidle0' });
  await p.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 60000 });
  await sleep(600);
  return p;
}
// 1) 홈 390
let p = await page({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await p.screenshot({ path: `${OUT}/01-home-390x844.png` });
console.log('SHOT 01', await p.evaluate(() => window.__ds.version));
await p.close();
// 2) 홈 1280
p = await page({ width: 1280, height: 800, deviceScaleFactor: 1 });
await p.screenshot({ path: `${OUT}/02-home-1280x800.png` });
await p.close();
// 3) 전투 — 바바리안 숲, 60초 진행(무기 3종 · 초월 1종)
p = await page({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const info = await p.evaluate(async () => {
  const g = window.__ds.game;
  window.__ds.ui.playHero('barbarian', 'forest', 'easy');
  g.hooks = { onLevelUp: () => {} };
  const bot = () => {
    const pl = g.player;
    let fx = 0, fy = 0;
    let nx = 0, ny = 0, nd = 1e9;
    for (const e of g.enemies) { if (e.dead) continue; const d = Math.hypot(e.x - pl.x, e.y - pl.y); if (d < nd) { nd = d; nx = e.x - pl.x; ny = e.y - pl.y; } }
    if (nd < 1e8) { const ux = nx / (nd || 1), uy = ny / (nd || 1); if (nd < 96) { fx -= ux * 1.7; fy -= uy * 1.7; } else if (nd > 150) { fx += ux; fy += uy; } fx += -uy; fy += ux; }
    pl.moveX = fx; pl.moveY = fy;
  };
  for (let i = 0; i < 60 * 75; i++) {
    while (g.levelQueue > 0) {
      const ch = g.buildChoices(3, false);
      const pick = ch.find((c) => c.kind === 'evolve') || ch.find((c) => c.kind === 'weaponUp' && c.id === 'whirlwind') || ch.find((c) => c.kind === 'passiveNew') || ch.find((c) => c.kind === 'weaponNew') || ch[0];
      g.phase = 'levelup';
      g.applyCard(pick);
    }
    if (g.phase !== 'playing') break;
    bot();
    g.update(1 / 60);
  }
  g.phase = 'playing';
  return { t: g.time.toFixed(1), lv: g.player.level, wpns: g.wpns.map((w) => `${w.id}${w.evo ? '(초월)' : 'Lv' + w.lv}`).join(' · '), enemies: g.enemies.length };
});
await sleep(500);
await p.screenshot({ path: `${OUT}/03-battle-barbarian-390x844.png` });
console.log('SHOT 03', JSON.stringify(info));
await p.close();
await browser.close();
server.close();
