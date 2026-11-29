import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';
const ROOT = '/workspace/drafts/diablo-survivor/dist';
const PORT = 5350;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
  const file = path.join(ROOT, url === '/' ? 'index.html' : url);
  if (!fs.existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' }).end(fs.readFileSync(file));
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: '/workspace/.tmp/al2023/lib:/workspace/.tmp/chromium-tmp' },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--mute-audio', '--user-data-dir=/workspace/.tmp/chrome-profile-shot'],
  headless: 'shell',
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
});
const page = await browser.newPage();
await page.setCacheEnabled(false);
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0' });
await page.waitForFunction(() => document.body.dataset.ready === '1');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (name) => { await page.screenshot({ path: `/workspace/browser/diablo-survivor-2026-11-29/${name}.png` }); console.log('shot', name); };

const play = async (seconds) =>
  page.evaluate((sec) => {
    const g = window.__ds.game;
    g.hooks = {};
    g.debug.god();
    const dt = 1 / 60;
    for (let t = 0; t < sec; t += dt) {
      if (g.levelQueue > 0) {
        const ch = g.buildChoices(3, true);
        const pref = ['evolve', 'weaponUp', 'weaponNew', 'passiveUp', 'passiveNew'];
        let pick = ch[0];
        for (const k of pref) { const c = ch.find((x) => x.kind === k); if (c) { pick = c; break; } }
        g.applyCard(pick);
        continue;
      }
      if (g.phase !== 'playing') break;
      const p = g.player;
      p.moveX = Math.cos(g.time * 0.6);
      p.moveY = Math.sin(g.time * 0.45);
      g.update(dt);
    }
  }, seconds);

await wait(700);
await shot('s01-home-390');
await page.evaluate(() => window.__ds.ui.show('stage'));
await wait(500);
await shot('s02-stage-390');
await page.evaluate(() => window.__ds.ui.startGame('forest'));
await wait(600);
await play(22);
await wait(900);
await shot('s03-forest-22s');
await play(45);
await wait(900);
await shot('s04-forest-70s');
await page.evaluate(() => { const g = window.__ds.game; g.finalPhase = true; g.bossIndex = 3; g.debug.spawnBoss('diablo'); });
await wait(1600);
await shot('s05-boss-diablo');
// 지옥 성채
await page.evaluate(() => window.__ds.ui.startGame('hell'));
await wait(500);
await play(40);
await page.evaluate(() => { const g = window.__ds.game; g.debug.spawnBoss('duriel'); });
await wait(1400);
await shot('s06-hell-boss');
// 카우
await page.evaluate(() => window.__ds.ui.startGame('cow'));
await wait(500);
await play(35);
await wait(800);
await shot('s07-cow-field');
// 진화 연출
await page.evaluate(() => {
  const g = window.__ds.game;
  g.debug.maxWeapon('multiArrow');
  g.debug.givePassive('projectiles', 1);
  const c = g.buildChoices(3, true).find((x) => x.kind === 'evolve');
  if (c) { g.phase = 'levelup'; g.applyCard(c); }
});
await wait(400);
await shot('s08-evolve-burst');
await page.evaluate(() => { const g = window.__ds.game; g.debug.step(1.2); });
await wait(600);
await shot('s09-evolved');
// 768×700 (갤럭시 Z 폴드 펼침) 실제 플레이 컷
await page.setViewport({ width: 768, height: 700, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.evaluate(() => window.__ds.ui.toHome());
await new Promise((r) => setTimeout(r, 500));
await shot('s10-home-768x700');
await page.evaluate(() => window.__ds.ui.startGame('forest'));
await new Promise((r) => setTimeout(r, 500));
await play(30);
await page.evaluate(() => { const g = window.__ds.game; g.debug.spawnBoss('duriel'); });
await new Promise((r) => setTimeout(r, 1500));
await shot('s11-play-768x700');
await browser.close();
server.close();
