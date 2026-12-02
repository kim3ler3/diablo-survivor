// PROJECT 3 PHASE D — 몹 10종 · 보스 6종 스크린샷 (로컬 debug dist · 라이브 배포 없음)
//   사용: DS_ROOT=<debug dist> node scripts/shot-project3-phase-d.mjs [출력폴더]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = process.env.DS_ROOT || '/workspace/drafts/diablo-survivor/dist-debug';
const OUT = process.argv[2] || '/workspace/reports/diablo-survivor-project3-phase-d';
const PORT = 5398;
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
async function launchBrowser() {
  return puppeteer.launch({
    executablePath: '/workspace/.tmp/chromium',
    env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
    args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', `--user-data-dir=/workspace/.tmp/chrome-profile-p3d-${process.pid}-${Math.random().toString(36).slice(2, 8)}`],
    headless: 'shell',
  });
}
// 이 환경의 렌더러는 페이지를 여러 번 새로 띄우면 메모리로 죽는다(스크린샷 누적). 섹션마다 브라우저를 새로 띄운다.
let browser = await launchBrowser();

async function setup(p, stage = 'forest') {
  await p.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 60000 });
  await sleep(600);
  await p.evaluate((stage) => {
    const ds = window.__ds;
    ds.ui.toHome();
    ds.ui.playHero('barbarian', stage, 'easy');
    const g = ds.game;
    g.hooks.onLevelUp = () => {};
    g.hooks.onEnd = () => {};
    g.spawnTimer = 1e9;
    g.eliteTimer = 1e9;
    g.bossQueue.length = 0;
    g.debug.god();
    g.player.xpNext = 1e9;
    g.enemies.length = 0;
    g.banner = null;
    g.bossAlert = null;
    g.texts.length = 0;
    g.effects.length = 0;
    g.hazards.length = 0;
    g.telegraphs.length = 0;
    g.wpns.length = 0; // 연출 확인용 — 자동 공격/피해 숫자를 끈다(판정 검증은 별도 스크립트)
    g.projectiles.length = 0;
    window.__t = {
      g,
      clear() {
        g.enemies.length = 0;
        g.eBullets.length = 0;
        g.telegraphs.length = 0;
        g.hazards.length = 0;
        g.effects.length = 0;
        g.texts.length = 0;
        g.deathFx.length = 0;
      },
      /** 몹 한 마리 고정 배치 — 결정론적 자세 */
      mob(id, dx, dy, opts = {}) {
        const e = g.spawnMob(id, { x: g.player.x + dx, y: g.player.y + dy, elite: !!opts.elite });
        if (!e) return null;
        e.spawnT = 0;
        e.speed = 0;
        e.hp = e.maxHp = 1e9;
        e.animT = opts.animT === undefined ? 0.0 : opts.animT;
        e.angle = opts.angle === undefined ? 0 : opts.angle;
        if (opts.state === 'attack') { e.atkAnimT = (e.atkAnimDur || 0.34) * 0.55; }
        if (opts.state === 'hit') { e.hurtT = 0.14; }
        if (opts.state === 'charge') { e.chargeWind = 0.22; e.angle = 0; }
        if (opts.state === 'aim') { e.shotCd = 0.12; e.angle = 0; }
        return e;
      },
      screen(x, y) {
        const z = g.zoom || 1;
        return { x: (x - g.cam.x) * z, y: (y - g.cam.y) * z };
      },
      boss(id, opts = {}) {
        g.enemies.length = 0;
        const b = g.spawnBoss(id, { index: 0 });
        b.spawnT = opts.spawnT === undefined ? 0 : opts.spawnT;
        b.hp = b.maxHp = 1e9;
        b.x = g.player.x;
        b.y = g.player.y - 210;
        b.animT = 0;
        b.aiT = 99;
        return b;
      },
      /** 보스 전조 강제 — 실제 beginBossAttack 과 같은 tell 을 만든다 */
      tell(kind) {
        const b = g.boss;
        const atk = (b.def.pattern.attacks || []).find((a) => a.kind === kind) || b.def.pattern.attacks[0];
        b.attackIdx = 0;
        g.beginBossAttack(b, atk);
        b.aiT = (b.cur.warn || 1) * 0.45;
        return { kind: b.tell && b.tell.kind, radius: b.tell && b.tell.radius, len: b.tell && b.tell.len, width: b.tell && b.tell.width };
      },
      step(sec) {
        for (let i = 0; i < Math.round(sec * 60); i++) {
          g.update(1 / 60);
          for (const e of g.enemies) { e.speed = 0; e.spawnT = 0; }
          if (g.boss) { g.boss.aiT = Math.max(g.boss.aiT, 0.05); }
        }
      },
      death(id, bossish = false) {
        g.enemies.length = 0;
        const e = bossish ? g.spawnBoss(id, { index: 0 }) : g.spawnMob(id, { x: g.player.x + 40, y: g.player.y - 60 });
        e.spawnT = 0;
        if (bossish) { e.x = g.player.x; e.y = g.player.y - 180; }
        g.spawnDeathFx(e);
        g.deathFx[g.deathFx.length - 1].t = 0.34;
        const i = g.enemies.indexOf(e);
        if (i >= 0) g.enemies.splice(i, 1);
        if (g.boss === e) g.boss = null;
      },
    };
  }, stage);
}

async function open(vp, stage = 'forest') {
  if (!browser || !browser.isConnected()) browser = await launchBrowser();
  const p = await browser.newPage();
  await p.setViewport(vp);
  await p.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0' });
  await setup(p, stage);
  return p;
}

/** 페이지를 새로 고쳐 메모리를 비우고 같은 준비 상태로 되돌린다(스크린샷이 길어지면 렌더러가 죽는 것 방지) */
async function reset(p, stage = 'forest') {
  await p.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0' });
  await setup(p, stage);
}

const shot = async (p, name) => {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await p.screenshot({ path: `${OUT}/${name}.png` });
      console.log('SHOT', name);
      return;
    } catch (err) {
      console.log('RETRY', name, String(err).slice(0, 80));
      await sleep(400);
    }
  }
};
const cropAt = async (p, name, cx, cy, w, h) => {
  const vp = p.viewport();
  const x = Math.max(0, Math.min(vp.width - w, cx - w / 2));
  const y = Math.max(0, Math.min(vp.height - h, cy - h * 0.62));
  await p.screenshot({ path: `${OUT}/${name}.png`, clip: { x, y, width: w, height: h } });
  console.log('SHOT', name, Math.round(x), Math.round(y));
};

// 섹션 선택(환경변수 ONLY=mobs|lineup|boss|pc|stage) — 한 번에 다 찍으면 이 환경에서 300초를 넘는다
const ONLY = process.env.ONLY || 'all';
const want = (k) => ONLY === 'all' || ONLY === k || (ONLY === 'boss' && k === 'boss');
const MOBS = ['fallen', 'scarab', 'flayer', 'goatman', 'skeleton', 'venomlord', 'deathlord', 'zombie', 'cow', 'cowChampion'];

// ---------- 1. 몹 10종 라인업 — 인게임 배율(390×844 · DPR2) ----------
if (want('mobs')) {
let p = await open({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await p.evaluate((MOBS) => {
  window.__t.clear();
  // 두 줄로 5+5 배치 — 화면 안에 들어오는 간격
  MOBS.forEach((id, i) => {
    const col = i % 5;
    const row = Math.floor(i / 5);
    window.__t.mob(id, (col - 2) * 92, -40 + row * 96, { animT: 0.35 });
  });
  window.__t.step(0.2);
}, MOBS);
await sleep(300);
await shot(p, '01-mob-lineup-390');
// 확대(줌 1.0) — 실루엣·역할 구분 확인용(간격을 화면 안으로 줄여 다시 배치)
await p.evaluate((MOBS) => {
  window.__ds.zoom.set(1);
  window.__t.clear();
  MOBS.forEach((id, i) => {
    const col = i % 5;
    const row = Math.floor(i / 5);
    window.__t.mob(id, (col - 2) * 56, -42 + row * 64, { animT: 0.35 });
  });
  window.__t.step(0.05);
}, MOBS);
await sleep(300);
await shot(p, '01b-mob-lineup-zoom100');
await p.evaluate(() => { window.__ds.zoom.set(0.5); });
await sleep(200);

// ---------- 2. 몹 역할별 상태(걷기·공격·피격·사망) 확대 ----------
const STATES = [
  ['walk', { animT: 0.55 }],
  ['attack', { state: 'attack' }],
  ['hit', { state: 'hit' }],
];
for (const [name, opt] of STATES) {
  await p.evaluate(([MOBS, opt]) => {
    window.__t.clear();
    MOBS.forEach((id, i) => {
      const col = i % 5;
      const row = Math.floor(i / 5);
      window.__t.mob(id, (col - 2) * 110, -60 + row * 120, opt);
    });
    window.__t.step(0.1);
  }, [MOBS, opt]);
  await sleep(200);
  await shot(p, `02-mob-${name}-390`);
}
// 사망 4프레임 — 4단계로 나눠 한 줄에
await p.evaluate(() => {
  window.__t.clear();
  ['fallen', 'skeleton', 'cow'].forEach((id, i) => {
    window.__t.mob(id, -110 + i * 110, 0, {});
  });
  window.__t.step(0.1);
  const list = [...window.__t.g.enemies];
  window.__t.g.enemies.length = 0;
  list.forEach((e, i) => {
    [0, 0.16, 0.32, 0.48].forEach((t, k) => {
      window.__t.g.deathFx.push({ id: e.def.id, boss: false, x: e.x - 0, y: e.y + 40, size: e.size * 0.8, dir: 1, t, fps: 6.7, dur: 0.6 });
    });
  });
});
await sleep(200);
for (const t of [0.02, 0.16, 0.32, 0.46]) {
  await p.evaluate((t) => { for (const d of window.__t.g.deathFx) d.t = t; }, t);
  await sleep(120);
  await shot(p, `03-death-${Math.round(t * 100)}`);
}

// ---------- 3. 역할 예고(돌진·조준) + 정예 ----------
await p.evaluate(() => {
  window.__t.clear();
  window.__t.mob('goatman', -70, 0, { state: 'charge' });
  window.__t.mob('skeleton', 90, -10, { state: 'aim' });
  window.__t.mob('fallen', -10, 90, { state: 'walk', animT: 0.2 });
  const el = window.__t.mob('scarab', 120, 100, { elite: true, animT: 0.3 });
  window.__t.step(0.05);
});
await sleep(250);
await shot(p, '04-role-tells-elite-390');

}

// ---------- 4. 보스 6종 — 위압감/실루엣 (인게임 배율) ----------
if (want('mobs') || want('lineup')) {
let p = await open({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
for (const id of ['andariel', 'duriel', 'diablo', 'cowKing', 'mephisto', 'baal']) {
  await p.evaluate((id) => {
    window.__t.clear();
    window.__t.boss(id, { spawnT: 0 });
    window.__t.g.boss.spawnT = 0;
    window.__t.g.enemies.forEach((e) => { e.spawnT = 0; });
    window.__t.step(0.05);
  }, id);
  await sleep(250);
  await shot(p, `10-boss-${id}-390`);
}
await p.close(); // 메모리 정리 — 다음 섹션이 렌더러를 새로 띄운다
await browser.close();
browser = await launchBrowser();
}

// ---------- 5. 보스 공격 8요소 — 등장/전조(패턴별)/빈틈/피격/사망 ----------
const BOSS_PATTERN = {
  andariel: ['zone', 'summon'],
  duriel: ['charge', 'nova'],
  diablo: ['barrage', 'nova'],
  cowKing: ['slam', 'summon'],
  mephisto: ['volley', 'zone'],
  baal: ['summon', 'slam'],
};
if (want('boss')) {
const BOSS_ONLY = (process.env.BOSS_ONLY || '').split(',').filter(Boolean);
let bp = null;
for (const id of Object.keys(BOSS_PATTERN).filter((k) => !BOSS_ONLY.length || BOSS_ONLY.includes(k))) {
  // 보스마다 브라우저를 새로 띄운다 — 한 렌더러에서 계속 찍으면 메모리로 죽는다
  if (bp) await bp.close();
  if (browser && browser.isConnected()) await browser.close();
  browser = await launchBrowser();
  bp = await open({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  // 등장 연출
  await bp.evaluate((id) => {
    window.__t.clear();
    window.__t.boss(id, { spawnT: 0.55 });
    window.__t.g.boss.spawnT = 0.55;
    window.__t.step(0.02);
  }, id);
  await sleep(200);
  await shot(bp, `11-${id}-entrance`);
  // 패턴별 전조
  for (const kind of BOSS_PATTERN[id]) {
    const info = await bp.evaluate(([id, kind]) => {
      window.__t.clear();
      window.__t.boss(id, { spawnT: 0 });
      window.__t.g.boss.spawnT = 0;
      window.__t.step(0.02);
      return window.__t.tell(kind);
    }, [id, kind]);
    await sleep(220);
    console.log('  tell', id, kind, JSON.stringify(info));
    await shot(bp, `12-${id}-tell-${kind}`);
  }
  // 빈틈 + 피격
  await bp.evaluate((id) => {
    window.__t.clear();
    const b = window.__t.boss(id, { spawnT: 0 });
    b.spawnT = 0;
    b.ai = 'recover';
    b.aiT = 0.6;
    b.cur = { recover: 1.2, name: '빈틈' };
    b.hurtT = 0.16;
    window.__t.step(0.02);
  }, id);
  await sleep(220);
  await shot(bp, `13-${id}-recover-hit`);
  // 사망 연출
  await bp.evaluate((id) => {
    window.__t.clear();
    window.__t.death(id, true);
    window.__t.g.deathFx[window.__t.g.deathFx.length - 1].t = 0.62;
    window.__t.step(0.02);
  }, id);
  await sleep(200);
  await shot(bp, `14-${id}-death`);
}
if (bp) await bp.close();
}

// ---------- 6. PC 1280 전투 ----------
if (want('pc')) {
let pc = await open({ width: 1280, height: 800, deviceScaleFactor: 1, isMobile: false });
await pc.evaluate((MOBS) => {
  window.__t.clear();
  MOBS.forEach((id, i) => {
    const a = (i / MOBS.length) * Math.PI * 2;
    window.__t.mob(id, Math.cos(a) * 210, Math.sin(a) * 170, { animT: 0.4 });
  });
  window.__t.boss('diablo', { spawnT: 0 });
  window.__t.g.boss.spawnT = 0;
  window.__t.step(0.1);
}, MOBS);
await sleep(300);
await shot(pc, '20-pc-1280-mobs-boss');
await pc.close();
}

// ---------- 7. 지옥·카우 바닥에서의 대비 ----------
if (want('stage')) {
for (const stage of ['hell', 'cow']) {
  const q = await open({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, stage);
  await q.evaluate((MOBS) => {
    window.__t.clear();
    MOBS.forEach((id, i) => {
      const col = i % 5;
      const row = Math.floor(i / 5);
      window.__t.mob(id, (col - 2) * 110, -60 + row * 120, { animT: 0.3 });
    });
    window.__t.step(0.1);
  }, MOBS);
  await sleep(300);
  await shot(q, `21-mob-lineup-${stage}`);
  await q.close();
}
}

if (browser && browser.isConnected()) await browser.close();
server.close();
console.log('DONE', OUT);
