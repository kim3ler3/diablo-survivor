// PROJECT 3 PHASE J — 그래픽 품질 3단계 스크린샷 (로컬 전용)
//   사용: DS_ROOT=<dist-debug> node scripts/shot-project3-phase-j.mjs [출력폴더]
//   캡처: 일시정지 품질 UI(보통/낮음) · 같은 장면의 낮음/보통/높음 · 보석 확대 · PC
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = process.env.DS_ROOT || '/workspace/drafts/diablo-survivor/dist-debug';
const OUT = process.argv[2] || '/workspace/reports/diablo-survivor-project3-phase-j';
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.DS_PORT || 5437);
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
const errors = [];
const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', `--user-data-dir=/workspace/.tmp/chrome-profile-p3j-shot-${process.pid}`],
  headless: 'shell',
});
async function open(vp) {
  const p = await browser.newPage();
  await p.setViewport(vp);
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await p.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0' });
  await p.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 90000 });
  await p.evaluate(() => {
    const ds = window.__ds;
    ds.account._internal.reset();
    ds.ui.signup('phasej', 'test1234');
    ds.ui.selectHero('sorceress');
    ds.ui.playHero('sorceress', 'forest', 'hard');
    const g = ds.game;
    g.hooks.onLevelUp = () => {};
    g.debug.god();
    g.player.xpNext = 1e9;
  });
  return p;
}
async function shot(p, name) {
  await p.evaluate(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch {} }));
  await sleep(120);
  await p.screenshot({ path: path.join(OUT, name) });
  console.log('  · ' + name);
}

// 같은 장면을 만든다(고정 시드) — 품질만 바꿔 세 번 캡처
const build = async (p) => {
  await p.evaluate(() => {
    const ds = window.__ds;
    const g = ds.game;
    let a = 20261202;
    Math.random = () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    g.start('sorceress', 'forest', 'hard');
    g.debug.god();
    for (const id of ['frozenOrb', 'chainLightning', 'emberWyrm']) {
      g.addWeapon(id, true);
      g.debug.maxWeapon(id);
      g.applyCard({ kind: 'evolve', weaponId: id });
    }
    g.speed = 3;
    for (let i = 0; i < 60 * 45; i++) {
      let k = 0;
      while (g.levelQueue > 0 && k++ < 40) {
        g.phase = 'levelup';
        const ch = g.buildChoices(3, false);
        g.applyCard(ch[0]);
        g.phase = 'playing';
      }
      g.player.moveX = Math.cos(i * 0.01);
      g.player.moveY = Math.sin(i * 0.01);
      g.update(1 / 60);
    }
    // 카메라를 보기 좋은 위치로 고정(보석·적·투사체가 한 화면에)
    g.cam.shake = 0;
  });
};
const captureQuality = async (p, level, name, region) => {
  await p.evaluate((lv) => {
    const ds = window.__ds;
    ds.quality.set(lv);
    const g = ds.game;
    g.cam.shake = 0;
    for (let i = 0; i < 3; i++) ds.renderer.draw(g, 1 / 60);
  }, level);
  await sleep(160);
  if (region) await p.screenshot({ path: path.join(OUT, name), clip: region });
  else await p.screenshot({ path: path.join(OUT, name) });
  console.log('  · ' + name);
};

// ---------- 모바일 ----------
const mp = await open({ width: 390, height: 844, deviceScaleFactor: 2 });
await build(mp);
await mp.evaluate(() => {
  const ds = window.__ds;
  ds.quality.set('normal');
});
await captureQuality(mp, 'low', '10-mobile-battle-low.png');
await captureQuality(mp, 'normal', '11-mobile-battle-normal.png');
await captureQuality(mp, 'high', '12-mobile-battle-high.png');
// 보석 확대(같은 영역) — 광채/반짝임 차이
await captureQuality(mp, 'normal', '13-mobile-gems-normal.png', { x: 60, y: 380, width: 270, height: 300 });
await captureQuality(mp, 'low', '14-mobile-gems-low.png', { x: 60, y: 380, width: 270, height: 300 });
await captureQuality(mp, 'high', '15-mobile-gems-high.png', { x: 60, y: 380, width: 270, height: 300 });

// 일시정지 화면 — 품질 UI
await mp.evaluate(() => {
  const ds = window.__ds;
  ds.game.speed = 1;
  ds.quality.set('normal');
  document.querySelector('#btn-pause').click();
});
await shot(mp, '20-mobile-pause-quality-normal.png');
await mp.evaluate(() => document.querySelector('#quality-btns .dmg-mode-btn[data-quality="low"]').click());
await shot(mp, '21-mobile-pause-quality-low.png');
await mp.evaluate(() => document.querySelector('#quality-btns .dmg-mode-btn[data-quality="high"]').click());
await shot(mp, '22-mobile-pause-quality-high.png');
await mp.close();

// ---------- PC ----------
const pc = await open({ width: 1280, height: 800, deviceScaleFactor: 1 });
await build(pc);
await captureQuality(pc, 'normal', '30-pc-battle-normal.png');
await captureQuality(pc, 'low', '31-pc-battle-low.png');
await captureQuality(pc, 'high', '32-pc-battle-high.png');
await pc.evaluate(() => {
  const ds = window.__ds;
  ds.quality.set('normal');
  document.querySelector('#btn-pause').click();
});
await shot(pc, '33-pc-pause-quality.png');
await pc.close();

await browser.close();
server.close();
console.log(`완료 — ${OUT} (오류 ${errors.length})`);
if (errors.length) console.log(errors.slice(0, 6));
