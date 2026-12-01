// PROJECT 3 PHASE C — 직업 캐릭터 6상태 스크린샷 (로컬 debug dist · 라이브 배포 없음)
//   사용: DS_ROOT=<debug dist> node scripts/shot-project3-phase-c.mjs [출력폴더]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = process.env.DS_ROOT || '/workspace/drafts/diablo-survivor/dist';
const OUT = process.argv[2] || '/workspace/reports/diablo-survivor-project3-phase-c';
const PORT = 5397;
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
const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', `--user-data-dir=/workspace/.tmp/chrome-profile-p3c-${process.pid}`],
  headless: 'shell',
});

async function open(vp) {
  const p = await browser.newPage();
  await p.setViewport(vp);
  await p.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0' });
  await p.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 60000 });
  await sleep(700);
  await p.evaluate(() => {
    const ds = window.__ds;
    window.__t = {
      play(hero, stage = 'forest') {
        ds.ui.toHome();
        ds.ui.playHero(hero, stage, 'easy');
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
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + 0.4;
          g.debug.spawnAt(i % 2 ? 'fallen' : 'zombie', g.player.x + Math.cos(a) * 170, g.player.y + Math.sin(a) * 140, false);
        }
        for (const e of g.enemies) { e.spawnT = 0; e.hp = 1e9; e.maxHp = 1e9; e.speed = 8; e.atkT = 1e9; }
        return g;
      },
      step(sec) {
        const g = ds.game;
        for (let i = 0; i < Math.round(sec * 60); i++) g.update(1 / 60);
      },
      // 상태를 결정론적으로 고정한다(속도 0 → 프레임이 흐르지 않는다)
      pose(state, h) {
        const g = ds.game;
        const p = g.player;
        g.speed = 0;
        p.atkT = 0; p.hurtT = 0; p.deathT = 0; p.moving = false; p.moveX = 0; p.moveY = 0;
        p.invuln = 0; p.hp = p.maxHp; p.healFlash = 0;
        if (state === 'idle') p.idleTime = 0.25;
        else if (state === 'walk') { p.moving = true; p.moveX = 1; p.moveY = 0; p.walkPhase = h === undefined ? 2.5 : h; }
        else if (state === 'attack') { p.atkT = 0.30 - (h === undefined ? 0.085 : h); }
        else if (state === 'cast') { p.atkT = 0.30 - (h === undefined ? 0.16 : h); }
        else if (state === 'runcast') { p.moving = true; p.moveX = 1; p.walkPhase = 5.5; p.atkT = 0.30 - (h === undefined ? 0.16 : h); }
        else if (state === 'hit') { p.hurtT = 0.6 - (h === undefined ? 0.06 : h); }
        else if (state === 'death') { p.hp = 0; p.deathT = h === undefined ? 0.30 : h; }
        return { state, atkT: p.atkT, hurtT: p.hurtT, deathT: p.deathT, moving: p.moving };
      },
      face(dir) { ds.game.player.facing = dir < 0 ? -1 : 1; },
      anim() { return ds.anim(); },
      center() {
        const g = ds.game;
        const z = g.zoom || 1;
        return { x: (g.player.x - g.cam.x) * z, y: (g.player.y - g.cam.y) * z };
      },
    };
  });
  return p;
}

const shot = async (p, name) => {
  await p.screenshot({ path: `${OUT}/${name}.png` });
  console.log('SHOT', name);
};
// 플레이어 주변 확대 크롭(픽셀 확인용)
const crop = async (p, name, w = 200, h = 200) => {
  const c = await p.evaluate(() => window.__t.center());
  const x = Math.max(0, Math.min(390 - w, c.x - w / 2));
  const y = Math.max(0, Math.min(844 - h, c.y - h + 55));
  await p.screenshot({ path: `${OUT}/${name}.png`, clip: { x, y, width: w, height: h } });
  console.log('SHOT', name, 'clip', Math.round(x), Math.round(y));
};

// ---------- 1. 직업 선택 화면(새 포트레이트) ----------
let p = await open({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await p.evaluate(() => { window.__ds.ui.toHome(); });
await sleep(300);
await shot(p, '01-hero-select');
await p.close();

// ---------- 2. 직업별 6상태 ----------
const HEROES = ['barbarian', 'amazon', 'sorceress'];
const PLAN = [
  ['idle', undefined, 1],
  ['walk', 2.5, 2],
  ['attack', 0.085, 3],
  ['runcast', 0.16, 4],
  ['hit', 0.06, 5],
  ['death', 0.30, 6],
];
for (let i = 0; i < HEROES.length; i++) {
  const hero = HEROES[i];
  p = await open({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.evaluate((hero) => { window.__t.play(hero); window.__t.step(0.5); }, hero);
  await sleep(200);
  for (const [state, h, idx] of PLAN) {
    await p.evaluate(([s, hh]) => window.__t.pose(s, hh), [state, h]);
    await sleep(120);
    const st = await p.evaluate(() => window.__t.anim());
    console.log('  ', hero, state, JSON.stringify(st.state), 'frame', st.frame, 'src', st.sheet && st.sheet.src);
    await shot(p, `2${i}-${hero}-${state}`);
  }
  await p.close();
}

// ---------- 3. 확대 크롭 — 걷기·공격·피격·사망 ----------
p = await open({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
for (const hero of HEROES) {
  await p.evaluate((hero) => { window.__t.play(hero); window.__t.step(0.5); }, hero);
  await sleep(150);
  for (const [state, h, tag] of [['walk', 2.5, 'walk'], ['attack', 0.085, 'attack'], ['hit', 0.06, 'hit'], ['death', 0.30, 'death']]) {
    await p.evaluate(([s, hh]) => window.__t.pose(s, hh), [state, h]);
    await sleep(110);
    await crop(p, `4${HEROES.indexOf(hero)}-${hero}-${tag}-zoom`);
  }
  // 좌우 반전 확인
  await p.evaluate(() => { window.__t.pose('walk', 2.5); window.__t.face(-1); });
  await sleep(110);
  await crop(p, `4${HEROES.indexOf(hero)}-${hero}-walk-flip-zoom`);
}
await p.close();

// ---------- 4. PC 전투 ----------
p = await open({ width: 1280, height: 800, deviceScaleFactor: 1 });
await p.evaluate(() => { window.__t.play('barbarian'); window.__t.step(0.8); window.__t.pose('runcast', 0.16); });
await sleep(180);
await shot(p, '70-pc-battle-barbarian');
await p.close();

await browser.close();
server.close();
console.log('done →', OUT);
