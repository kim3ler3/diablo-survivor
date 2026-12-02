// PROJECT 3 PHASE F — 타격감/전투 피드백 스크린샷 (로컬 debug dist · 라이브 배포 없음)
//   사용: DS_ROOT=<debug dist> node scripts/shot-project3-phase-f.mjs [출력폴더]
//   ONLY=events|combat|settings|pc|all
//   섹션마다 브라우저를 새로 띄운다(누적 스크린샷으로 렌더러가 죽는 환경).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = process.env.DS_ROOT || '/workspace/drafts/diablo-survivor/dist-debug';
const OUT = process.argv[2] || '/workspace/reports/diablo-survivor-project3-phase-f';
const PORT = Number(process.env.DS_PORT || 5393);
const ONLY = process.env.ONLY || 'all';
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
    args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', `--user-data-dir=/workspace/.tmp/chrome-profile-p3f-shot-${process.pid}-${Math.random().toString(36).slice(2, 7)}`],
    headless: 'shell',
  });
}

async function open(browser, vp, hero = 'barbarian') {
  const p = await browser.newPage();
  await p.setViewport(vp);
  await p.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0' });
  await p.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 60000 });
  await sleep(400);
  await p.evaluate((hero) => {
    const ds = window.__ds;
    ds.ui.toHome();
    ds.ui.playHero(hero, 'forest', 'easy');
    const g = ds.game;
    g.hooks.onLevelUp = () => {};
    g.hooks.onEnd = () => {};
    g.spawnTimer = 1e9; g.eliteTimer = 1e9; g.bossQueue.length = 0;
    g.debug.god();
    g.player.xpNext = 1e9;
    g.player.x = 1200; g.player.y = 1200;
    g.cam.x = 1200; g.cam.y = 1200;
    g.wpns.length = 0;
    g.enemies.length = 0; g.projectiles.length = 0; g.hazards.length = 0;
    g.effects.length = 0; g.particles.length = 0; g.telegraphs.length = 0; g.eBullets.length = 0;
    g.texts.length = 0; g.deathFx.length = 0; g.banner = null; g.bossAlert = null;
    g.speed = 0;
    ds.ui.setShakePct(70);
    g.setZoom(0.7);
    g.zoom = 0.7; g.zoomTarget = 0.7; g.viewW = g.w / 0.7; g.viewH = g.h / 0.7;
    g.setDamageMode('off'); // 연출을 가리지 않게 숫자는 끄고 촬영한다(보고서에 명시)
  }, hero);
  return p;
}

const shot = async (p, name) => {
  for (let i = 0; i < 3; i++) {
    try {
      await p.screenshot({ path: `${OUT}/${name}.png` });
      console.log('SHOT', name);
      return;
    } catch (err) {
      console.log('RETRY', name, String(err).slice(0, 70));
      await sleep(400);
    }
  }
};
const cropCenter = async (p, name, w = 360, h = 380, dx = 0) => {
  const vp = p.viewport();
  await p.screenshot({ path: `${OUT}/${name}.png`, clip: { x: Math.max(0, Math.min(vp.width - w, vp.width / 2 - w / 2 + dx)), y: Math.max(0, vp.height / 2 - h * 0.58), width: w, height: h } });
  console.log('SHOT', name);
};

// 한 사건을 고정 장면에서 한 번 일으킨다
async function event(p, kind) {
  return p.evaluate(async (kind) => {
    const ds = window.__ds;
    const g = ds.game;
    const P = g.player;
    g.enemies.length = 0; g.projectiles.length = 0; g.hazards.length = 0;
    g.effects.length = 0; g.particles.length = 0; g.texts.length = 0; g.deathFx.length = 0;
    g.pickups.length = 0; g.corpses.length = 0;
    g.screenFlash = null; g.cam.shake = 0; g.cam.shakeAmp = 0; g.cam.shakeT = 0;
    g.fxWinT = -1; g.fxWinN = 0; g.fxSwingN = 0; g.lastScreenAt = -99;
    g.banner = null; g.bossAlert = null;
    P.hp = P.maxHp;
    const mk = (x, y, opts = {}) => {
      const e = g.spawnMob(opts.id || 'fallen', { x, y, elite: !!opts.elite });
      if (e) { e.spawnT = 0; e.speed = 0; e.atkT = 1e9; e.hp = opts.hp === undefined ? 1e9 : opts.hp; e.maxHp = e.hp; e.angle = 0; }
      return e;
    };
    // 주변에 구경꾼 몇 마리(장면이 비지 않게) — 판정·연출 확인용 고정 배치
    const crowd = [];
    for (let i = 0; i < 5; i++) crowd.push(mk(P.x - 170 + i * 56, P.y - 120 + (i % 2) * 26, { hp: 1e9 }));
    const e = mk(P.x + 125, P.y + 2, { hp: 1e9, id: 'venomlord' });
    const step = (n) => { for (let i = 0; i < n; i++) { g.updateEffects(1 / 60); g.updateParticles(1 / 60); } };
    let boss = null;
    if (kind === 'hit') g.damageEnemy(e, 8, { color: '#ffe9b0', src: 'multiShot' });
    else if (kind === 'heavy') g.damageEnemy(e, 8, { color: '#ffd08a', heavy: true, src: 'hammerOfAncients' });
    else if (kind === 'crit') g.damageEnemy(e, 8, { color: '#ffe36b', critChance: 1, src: 'piercer' });
    else if (kind === 'execute') g.executeEnemy(e, 'decisiveStrike', { color: '#ffd6a0' });
    else if (kind === 'kill') {
      e.hp = 1; e.maxHp = 1;
      g.damageEnemy(e, 99, { color: '#ffe9b0', src: 'multiShot' });
    } else if (kind === 'eliteKill') {
      const el = mk(P.x + 125, P.y + 8, { hp: 1, elite: true, id: 'venomlord' });
      g.damageEnemy(el, 999, { color: '#ffd06a', src: 'whirlwind' });
    } else if (kind === 'bossHit' || kind === 'bossKill') {
      boss = g.spawnBoss('andariel');
      boss.x = P.x + 130; boss.y = P.y + 10; boss.atkT = 1e9; boss.speed = 0;
      boss.spawnT = 0; boss.vulnMul = 1;
      boss.hp = boss.maxHp = 1e9;
      g.bossAlert = null; g.banner = null; g.cam.shake = 0; g.cam.shakeAmp = 0; g.cam.shakeT = 0;
      if (kind === 'bossHit') g.damageEnemy(boss, 12, { color: '#c9a6ff', src: 'multiShot' });
      else { boss.hp = 1; g.damageEnemy(boss, 9999, { color: '#fff', src: 'multiShot' }); }
    } else if (kind === 'levelUp') {
      g.addXp(P.xpNext);
    }
    step(kind === 'levelUp' ? 5 : kind === 'kill' || kind === 'eliteKill' ? 5 : 3);
    // 카메라를 플레이어 중심에 고정(흔들림은 살린다)
    g.cam.x = P.x - g.viewW / 2;
    g.cam.y = P.y - g.viewH / 2;
    return { phase: g.phase, zoom: g.zoom, viewW: Math.round(g.viewW), mode: g.dmgMode, target: (g.enemies[g.enemies.length - 1] || {}).typeId, log: g.debug.feedback().log.map((x) => x.k), shake: +g.cam.shake.toFixed(2), effects: g.effects.length };
  }, kind);
}

if (ONLY === 'all' || ONLY === 'events') {
  const browser = await launchBrowser();
  const p = await open(browser, { width: 390, height: 844, deviceScaleFactor: 2 }, 'barbarian');
  const evs = [
    ['hit', '10-hit-일반피격'],
    ['heavy', '11-heavy-강한공격'],
    ['crit', '12-crit-치명타'],
    ['execute', '13-execute-처형'],
    ['bossHit', '14-bossHit-보스피격'],
    ['kill', '15-kill-몬스터사망'],
    ['eliteKill', '16-eliteKill-정예처치'],
    ['bossKill', '17-bossKill-보스처치'],
    ['levelUp', '18-levelUp-레벨업'],
  ];
  for (const [kind, name] of evs) {
    const res = await event(p, kind);
    console.log('EVENT', kind, JSON.stringify(res));
    await sleep(60);
    await cropCenter(p, name, 380, 420, 55);
  }
  await browser.close();
  console.log('DONE events');
}

if (ONLY === 'all' || ONLY === 'combat') {
  const browser = await launchBrowser();
  const p = await open(browser, { width: 390, height: 844, deviceScaleFactor: 2 }, 'barbarian');
  for (const [speed, name] of [[1, '20-combat-1x'], [3, '21-combat-3x']]) {
    await p.evaluate(async (speed) => {
      const ds = window.__ds;
      const g = ds.game;
      g.wpns.length = 0;
      for (const id of ['hammerOfAncients', 'seismicSlam', 'doubleThrow']) { const w = g.debug.makeWeapon(id); w.lv = 5; w.evo = true; w.cd = 0; g.wpns.push(w); }
      g.enemies.length = 0;
      for (let i = 0; i < 22; i++) {
        const a = (i / 22) * Math.PI * 2;
        const e = g.spawnMob(i % 4 === 0 ? 'zombie' : 'fallen', { x: g.player.x + Math.cos(a) * 190, y: g.player.y + Math.sin(a) * 190 });
        if (e) { e.spawnT = 0; e.atkT = 1e9; e.hp = 1e9; e.maxHp = 1e9; e.speed = 3; e._pin = { dx: e.x - g.player.x, dy: e.y - g.player.y }; }
      }
      g.speed = speed;
      g.bossWarn = 0;
    }, speed);
    await sleep(speed === 1 ? 1400 : 900);
    await shot(p, name);
  }
  await browser.close();
  console.log('DONE combat');
}

if (ONLY === 'all' || ONLY === 'settings') {
  const browser = await launchBrowser();
  const p = await open(browser, { width: 390, height: 844, deviceScaleFactor: 2 }, 'barbarian');
  await p.evaluate(() => {
    const ds = window.__ds;
    for (const id of ['hammerOfAncients', 'seismicSlam']) { const w = ds.game.debug.makeWeapon(id); w.lv = 5; w.evo = true; w.cd = 0; ds.game.wpns.push(w); }
    ds.ui.setShakePct(100);
    ds.game.hooks.onLevelUp = () => {};
    ds.ui.pause();
    ds.ui.syncShake();
  });
  await sleep(500);
  await shot(p, '30-pause-shake-100');
  await p.evaluate(() => { window.__ds.ui.setShakePct(0); });
  await sleep(300);
  await shot(p, '31-pause-shake-off');
  await p.evaluate(() => { window.__ds.ui.setShakePct(100); });
  await sleep(300);
  const clip = await p.evaluate(() => {
    const el = document.querySelector('#shake-presets').closest('.shake-setting').getBoundingClientRect();
    return { x: Math.max(0, el.x - 6), y: Math.max(0, el.y - 6), width: el.width + 12, height: el.height + 12 };
  });
  await p.screenshot({ path: `${OUT}/32-shake-panel-100.png`, clip });
  console.log('SHOT 32-shake-panel-100');
  await browser.close();
  console.log('DONE settings');
}

if (ONLY === 'all' || ONLY === 'pc') {
  const browser = await launchBrowser();
  const p = await open(browser, { width: 1280, height: 800, deviceScaleFactor: 1 }, 'barbarian');
  await p.evaluate(async () => {
    const ds = window.__ds;
    const g = ds.game;
    g.wpns.length = 0;
    for (const id of ['decisiveStrike', 'doubleThrow']) { const w = g.debug.makeWeapon(id); w.lv = 5; w.evo = true; w.cd = 0.3 + Math.random() * 0.6; g.wpns.push(w); }
    g.enemies.length = 0;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const e = g.spawnMob(i % 5 === 0 ? 'zombie' : 'fallen', { x: g.player.x + Math.cos(a) * 150, y: g.player.y + Math.sin(a) * 150 });
      if (e) { e.spawnT = 0; e.atkT = 1e9; e.hp = 1e9; e.maxHp = 1e9; e.speed = 3; e._pin = { dx: e.x - g.player.x, dy: e.y - g.player.y }; }
    }
    g.speed = 1;
  });
  await sleep(2400);
  await shot(p, '40-pc-1280-combat');
  await browser.close();
  console.log('DONE pc');
}

server.close();
console.log('DONE');
