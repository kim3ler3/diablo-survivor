// PROJECT 3 PHASE G — 전장 그래픽 개선 스크린샷 (로컬 debug dist · 라이브 배포 없음)
//   사용: DS_ROOT=<debug dist> node scripts/shot-project3-phase-g.mjs [출력폴더]
//   ONLY=mobile|detail|pc|all   PREFIX=<파일 접두사>
//   섹션마다 브라우저를 새로 띄운다(누적 스크린샷으로 렌더러가 죽는 환경).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = process.env.DS_ROOT || '/workspace/drafts/diablo-survivor/dist-debug';
const OUT = process.argv[2] || '/workspace/reports/diablo-survivor-project3-phase-g';
const PREFIX = process.env.PREFIX || '';
const ONLY = process.env.ONLY || 'all';
const PORT = Number(process.env.DS_PORT || 5413);
fs.mkdirSync(OUT, { recursive: true });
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

function launchBrowser() {
  return puppeteer.launch({
    executablePath: '/workspace/.tmp/chromium',
    env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
    args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', `--user-data-dir=/workspace/.tmp/chrome-profile-p3g-shot-${process.pid}-${Math.random().toString(36).slice(2, 7)}`],
    headless: 'shell',
  });
}

// 고정 장면 — 같은 시드·같은 배치라 before/after 비교가 가능하다
async function stagePage(browser, vp, stage, opts = {}) {
  const p = await browser.newPage();
  await p.setViewport(vp);
  await p.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0' });
  await p.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 60000 });
  await sleep(300);
  await p.evaluate((stage, opts) => {
    const ds = window.__ds;
    let s = 424242;
    Math.random = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
    ds.ui.toHome();
    ds.ui.playHero('barbarian', stage, 'easy');
    const g = ds.game;
    g.hooks.onLevelUp = () => {};
    g.hooks.onEnd = () => {};
    g.spawnTimer = 1e9; g.eliteTimer = 1e9; g.bossQueue.length = 0;
    g.debug.god();
    g.player.xpNext = 1e9;
    g.player.x = 1200; g.player.y = 1180;
    g.cam.x = 1200 - g.viewW / 2; g.cam.y = 1180 - g.viewH / 2;
    g.wpns.length = 0;
    g.enemies.length = 0; g.projectiles.length = 0; g.hazards.length = 0;
    g.effects.length = 0; g.particles.length = 0; g.telegraphs.length = 0; g.eBullets.length = 0;
    g.texts.length = 0; g.deathFx.length = 0; g.banner = null; g.bossAlert = null; g.pickups.length = 0;
    g.setDamageMode('off');
    ds.ui.setShakePct(0);
    if (opts.zoom) g.setZoom(opts.zoom);
    const ids = ['fallen', 'goatman', 'skeleton', 'zombie'];
    const spots = [[-260, -150], [-120, -210], [60, -190], [220, -120], [-230, 60], [-70, 140], [70, 60], [200, 170], [280, 10], [-20, -40]];
    spots.forEach(([dx, dy], i) => {
      const e = g.spawnMob(ids[i % ids.length], { x: g.player.x + dx, y: g.player.y + dy });
      if (e) { e.spawnT = 0; e.speed = 0; e.atkT = 1e9; e.hp = 1e9; e.maxHp = 1e9; e.angle = 0; e.bob = 0; }
    });
    g.speed = 0;
  }, stage, opts);
  await sleep(600);
  return p;
}

const shot = async (p, name, clip) => {
  for (let i = 0; i < 3; i++) {
    try {
      await p.screenshot(clip ? { path: `${OUT}/${PREFIX}${name}.png`, clip } : { path: `${OUT}/${PREFIX}${name}.png` });
      console.log('SHOT', PREFIX + name);
      return;
    } catch (err) {
      console.log('RETRY', name, String(err).slice(0, 60));
      await sleep(400);
    }
  }
};

const STAGES = [['forest', 'forest-어둠의숲'], ['hell', 'hell-지옥성채'], ['cow', 'cow-들소목초지']];

if (ONLY === 'all' || ONLY === 'mobile') {
  const browser = await launchBrowser();
  for (const [stage, label] of STAGES) {
    const p = await stagePage(browser, { width: 390, height: 844, deviceScaleFactor: 2 }, stage);
    await shot(p, `10-mobile-${label}`);
    await p.close();
  }
  await browser.close();
}
if (ONLY === 'all' || ONLY === 'detail') {
  const browser = await launchBrowser();
  for (const [stage, label] of STAGES) {
    const p = await stagePage(browser, { width: 390, height: 844, deviceScaleFactor: 2 }, stage, { zoom: 1 });
    await shot(p, `20-detail-${label}`, { x: 25, y: 330, width: 340, height: 340 });
    await p.close();
  }
  await browser.close();
}
if (ONLY === 'all' || ONLY === 'pc') {
  const browser = await launchBrowser();
  for (const [stage, label] of STAGES) {
    const p = await stagePage(browser, { width: 1280, height: 800, deviceScaleFactor: 1 }, stage);
    await shot(p, `30-pc-${label}`);
    await p.close();
  }
  await browser.close();
}
server.close();
console.log('done →', OUT);
