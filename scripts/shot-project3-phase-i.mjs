// PROJECT 3 PHASE I — 아이콘 노출 지점 스크린샷 (로컬 전용)
//   사용: DS_ROOT=<dist-debug> node scripts/shot-project3-phase-i.mjs [출력폴더]
//   ONLY=home|stage|hud|levelup|pause|over|challenge|shop|codex|all
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = process.env.DS_ROOT || '/workspace/drafts/diablo-survivor/dist-debug';
const OUT = process.argv[2] || '/workspace/reports/diablo-survivor-project3-phase-i';
const ONLY = process.env.ONLY || 'all';
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.DS_PORT || 5433);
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
async function launch() {
  return puppeteer.launch({
    executablePath: '/workspace/.tmp/chromium',
    env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
    args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', `--user-data-dir=/workspace/.tmp/chrome-profile-p3i-shot-${process.pid}-${Math.random().toString(36).slice(2, 7)}`],
    headless: 'shell',
  });
}
async function open(browser, vp, hero = 'barbarian', stage = 'forest') {
  const p = await browser.newPage();
  await p.setViewport(vp);
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await p.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0' });
  await p.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 60000 });
  await p.evaluate((hero, stage) => {
    const ds = window.__ds;
    ds.account._internal.reset();
    ds.ui.signup('phasei', 'test1234');
    ds.ui.selectHero(hero);
    ds.ui.playHero(hero, stage, 'easy');
    const g = ds.game;
    g.hooks.onLevelUp = () => {};
    g.spawnTimer = 1e9; g.eliteTimer = 1e9; g.bossQueue.length = 0;
    g.debug.god();
    g.player.xpNext = 1e9;
    g.enemies.length = 0; g.projectiles.length = 0; g.hazards.length = 0;
  }, hero, stage);
  await sleep(450);
  return p;
}
async function shot(p, name) {
  // 헤드리스 셸은 일시정지 중 프레임을 만들지 않아 CSS 등장 애니메이션이 0%에 멈춘다 — 캡처 전에 끝낸다
  await p.evaluate(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch {} }));
  await p.screenshot({ path: path.join(OUT, name + '.png') });
  console.log('shot', name);
}
async function home(browser, vp, tag) {
  const p = await browser.newPage();
  await p.setViewport(vp);
  await p.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0' });
  await p.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 60000 });
  await p.evaluate(() => { const ds = window.__ds; ds.account._internal.reset(); ds.ui.signup('phasei', 'test1234'); ds.ui.toHome(); });
  await sleep(350);
  await shot(p, `${tag}-01-home`);
  await p.evaluate(() => document.querySelector('#btn-start').click());
  await sleep(400);
  await shot(p, `${tag}-02-stage-select`);
  await p.close();
}

if (ONLY === 'all' || ONLY === 'home') {
  const b = await launch();
  await home(b, { width: 390, height: 844, deviceScaleFactor: 2 }, '10-mobile');
  await home(b, { width: 1280, height: 800, deviceScaleFactor: 2 }, '20-pc');
  await b.close();
}

if (ONLY === 'all' || ONLY === 'hud') {
  const b = await launch();
  const p = await open(b, { width: 390, height: 844, deviceScaleFactor: 2 });
  await p.evaluate(() => {
    const ds = window.__ds;
    const g = ds.game;
    g.wpns.length = 0;
    for (const [id, evo] of [['whirlwind', true], ['doubleThrow', false], ['hammerOfAncients', false]]) {
      const w = g.debug.makeWeapon(id); w.lv = evo ? 5 : 4; w.evo = evo; g.wpns.push(w);
    }
    ['attackPower', 'attackSpeed', 'moveSpeed', 'magnet', 'vitality', 'projectiles'].forEach((id, i) => g.debug.givePassive(id, i % 5 === 0 ? 5 : 3));
    ds.ui.syncHud();
  });
  await sleep(500);
  await shot(p, '30-mobile-hud-9slots');
  await p.evaluate(() => { window.__ds.game.speed = 3; window.__ds.ui.syncHud(); });
  await sleep(200);
  await shot(p, '31-mobile-hud-speed3');
  await p.close();
  const q = await open(b, { width: 1280, height: 800, deviceScaleFactor: 2 });
  await q.evaluate(() => {
    const ds = window.__ds;
    const g = ds.game;
    g.wpns.length = 0;
    for (const [id, evo] of [['whirlwind', false], ['doubleThrow', true], ['hammerOfAncients', true]]) { const w = g.debug.makeWeapon(id); w.lv = 5; w.evo = evo; g.wpns.push(w); }
    ['attackPower', 'attackSpeed', 'moveSpeed', 'magnet', 'vitality', 'projectiles'].forEach((id, i) => g.debug.givePassive(id, i % 5 === 0 ? 5 : 3));
    ds.ui.syncHud();
  });
  await sleep(500);
  await shot(q, '32-pc-hud-9slots');
  await q.close();
  await b.close();
}

if (ONLY === 'all' || ONLY === 'levelup' || ONLY === 'pause' || ONLY === 'over' || ONLY === 'challenge' || ONLY === 'shop' || ONLY === 'codex') {
  const b = await launch();
  const p = await open(b, { width: 390, height: 844, deviceScaleFactor: 2 });
  if (ONLY === 'all' || ONLY === 'levelup') {
    await p.evaluate(() => {
      const g = window.__ds.game;
      g.wpns.length = 0;
      const w = g.debug.makeWeapon('whirlwind'); w.lv = 5; w.evo = false; g.wpns.push(w);
      g.debug.givePassive('attackSpeed', 1);
      window.__ds.ui.openCards(true);
    });
    await sleep(350);
    await shot(p, '40-mobile-levelup-evolve-card');
    await p.evaluate(() => document.querySelector('#modal-levelup').classList.add('hidden'));
  }
  if (ONLY === 'all' || ONLY === 'pause') {
    const pauseState = await p.evaluate(() => { const g = window.__ds.game; g.phase = 'playing'; window.__ds.ui.pause(); const m = document.querySelector('#modal-pause'); const c = m.querySelector('.modal-card'); const cs = getComputedStyle(m); const bs = getComputedStyle(c); const r = c.getBoundingClientRect(); return { phase: g.phase, hidden: m.classList.contains('hidden'), display: cs.display, vis: cs.visibility, op: cs.opacity, z: cs.zIndex, card: [r.left,r.top,r.width,r.height], cardDisplay: bs.display, cardOp: bs.opacity }; });
    console.log('PAUSE', JSON.stringify(pauseState));
    await sleep(500);
    console.log('PAUSE2', JSON.stringify(await p.evaluate(() => { const m = document.querySelector('#modal-pause'); const c = m.querySelector('.modal-card'); const cs=getComputedStyle(m); const anims=m.getAnimations().map(a=>({n:a.animationName||a.id, t:a.currentTime, st:a.playState, dur:a.effect&&a.effect.getTiming().duration, fill:a.effect&&a.effect.getTiming().fill})); return { op: cs.opacity, dur: cs.animationDuration, delay: cs.animationDelay, fill: cs.animationFillMode, anims, htmlHasHiddenClass: m.className }; })));
    await shot(p, '41-mobile-pause');
    await p.evaluate(() => document.querySelector('#btn-resume').click());
  }
  if (ONLY === 'all' || ONLY === 'over') {
    await p.evaluate(() => {
      const ds = window.__ds; const g = ds.game;
      g.player.level = 12; g.kills = 321; g.gold = 77; g.time = 96;
      g.wpns.length = 0;
      for (const [id, evo] of [['whirlwind', true], ['doubleThrow', false], ['hammerOfAncients', true]]) { const w = g.debug.makeWeapon(id); w.lv = 5; w.evo = evo; g.wpns.push(w); }
      g.endRun(false);
    });
    await sleep(1300);
    await shot(p, '42-mobile-result');
  }
  if (ONLY === 'all' || ONLY === 'challenge') {
    await p.evaluate(() => { document.querySelector('#modal-over').classList.add('hidden'); window.__ds.ui.openChallenges(); });
    await sleep(350);
    await shot(p, '43-mobile-challenges');
    await p.evaluate(() => window.__ds.ui.closeChallenges());
  }
  if (ONLY === 'all' || ONLY === 'shop') {
    await p.evaluate(() => window.__ds.ui.openShop());
    await sleep(300);
    await shot(p, '44-mobile-shop');
    await p.evaluate(() => window.__ds.ui.closeShop());
  }
  if (ONLY === 'all' || ONLY === 'codex') {
    await p.evaluate(() => {
      const acc = window.__ds.account._internal.current();
      for (const id of ['multiShot', 'frozenOrb', 'whirlwind']) {
        acc.codex.weapons[id] = { seen: true, seenAt: 1, maxLv: 5, maxAt: 1, evolvedAt: 1 };
      }
      window.__ds.ui.toHome(); window.__ds.ui.openCodex(); window.__ds.ui.setCodexTab('evolutions');
    });
    await sleep(350);
    await shot(p, '45-mobile-codex-evolutions');
    await p.close();
    const q = await b.newPage();
    await q.setViewport({ width: 1280, height: 800, deviceScaleFactor: 2 });
    await q.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0' });
    await q.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 60000 });
    await q.evaluate(() => {
      const ds = window.__ds;
      const acc = ds.account._internal.current();
      for (const id of ['multiShot', 'frozenOrb', 'whirlwind', 'meteor']) acc.codex.weapons[id] = { seen: true, seenAt: 1, maxLv: 5, maxAt: 1, evolvedAt: id === 'whirlwind' ? 1 : 0 };
      ds.ui.toHome(); ds.ui.openCodex(); ds.ui.setCodexTab('weapons');
    });
    await sleep(350);
    await shot(q, '46-pc-codex-weapons');
    await q.close();
  }
  await b.close();
}

if (errors.length) console.log('ERRORS', JSON.stringify(errors.slice(0, 10), null, 2));
else console.log('NO CONSOLE/PAGE ERRORS');
server.close();
